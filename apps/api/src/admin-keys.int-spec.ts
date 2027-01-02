import 'reflect-metadata';
import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { IssueSetupToken } from '@pilo/admins';
import { loadApiConfig } from '@pilo/config';
import { DEFAULT_APPLICATION_ID, runMigrations } from '@pilo/database';
import { installJobsSchema } from '@pilo/jobs';
import { closePool, testDatabaseUrl } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';

// Admin API keys (ADR-024, #449), end to end, on a database of its own whose owner is, as in
// production, neither superuser nor BYPASSRLS: row level security applies to every statement the
// API makes. Two instances share that database: an operated one (an operator key and its
// console's platform), whose developers are the operator's, and a self-hosted one (neither), whose
// admins sign in with a password.
const NAME = 'admin_keys';
const OWNER_ROLE = 'pilo_admin_keys_owner_test';
const OWNER_PASSWORD = 'admin-keys-owner';
const OPERATOR_KEY = 'admin-keys-test-operator-key-0123456789-abcdef';
const ADMIN_SECRET = 'admin-keys-test-admin-secret-0123456789';
const CONSOLE_HOST = 'console.example.test';
const PLATFORM_URL = 'https://platform.example.test/v1';
const COOKIE = '__Host-platform-console';
const PASSWORD = 'correct horse battery';
const OWNER = { email: 'owner@example.test', name: 'Self Owner', password: PASSWORD };
// A secret in the format of an admin key that no key has.
const UNKNOWN_KEY = `pak_${'0'.repeat(40)}`;

interface Session {
  cookie: string;
  csrfToken: string;
}

let app: INestApplication;
let selfHosted: INestApplication;
// The test server's superuser, on the server and on the database: fixtures and assertions.
const server = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
let database: Pool;

const operator = { authorization: `Bearer ${OPERATOR_KEY}` };
const http = (instance: INestApplication = app) => request(instance.getHttpServer());
const onConsole = (session?: Session) => ({
  host: CONSOLE_HOST,
  ...(session ? { cookie: `${COOKIE}=${session.cookie}`, 'x-csrf-token': session.csrfToken } : {}),
});
const inApplication = (session: Session, application: string) => ({
  ...onConsole(session),
  'x-pilo-application': application,
});
// A bearer credential on the console's host, where the admin API answers.
const withKey = (secret: string, application?: string) => ({
  host: CONSOLE_HOST,
  authorization: `Bearer ${secret}`,
  ...(application ? { 'x-pilo-application': application } : {}),
});
const sessionOf = (response: request.Response): Session => ({
  cookie: ([] as string[])
    .concat(response.headers['set-cookie'] ?? [])
    .find((value) => value.startsWith(`${COOKIE}=`))!
    .split(';')[0]!
    .slice(COOKIE.length + 1),
  csrfToken: response.body.csrfToken as string,
});
const rows = async (text: string, values: unknown[] = []) =>
  (await database.query(text, values)).rows;
// The answer without its request id: what tells two refusals apart, if anything.
const answer = (response: request.Response) => {
  const { requestId: _requestId, ...body } = response.body as Record<string, unknown>;
  return { status: response.status, body };
};

// Admin keys of an application, through the console.
const createKey = (headers: Record<string, string>, body: object) =>
  http().post('/v1/admin/admin-keys').set(headers).send(body);
const listKeys = (headers: Record<string, string>) =>
  http().get('/v1/admin/admin-keys').set(headers);
const revokeKey = (headers: Record<string, string>, id: string) =>
  http().delete(`/v1/admin/admin-keys/${id}`).set(headers);
const keyIn = async (headers: Record<string, string>, body: object) =>
  (await createKey(headers, body).expect(201)).body as {
    id: string;
    secret: string;
    prefix: string;
    scopes: string[];
  };
// A read and a write of the catalog: the write's empty body answers 400 once authorized.
const reads = (headers: Record<string, string>, instance?: INestApplication) =>
  http(instance).get('/v1/admin/catalog/products').set(headers);
const writes = (headers: Record<string, string>, instance?: INestApplication) =>
  http(instance).post('/v1/admin/catalog/products').set(headers).send({});

// The operator's people and applications (ADR-022 §§ 5, 9).
const profile = (externalId: string) => ({
  email: `${externalId}@example.test`,
  name: externalId,
});
const createOwned = async (slug: string, owner: string) =>
  (
    await http()
      .post('/v1/operator/applications')
      .set(operator)
      .send({ slug, name: `App ${slug}`, owner: { externalId: owner, ...profile(owner) } })
      .expect(201)
  ).body.id as string;
const putDirect = (application: string, externalId: string, role: string) =>
  http()
    .put(`/v1/operator/applications/${application}/principals/${externalId}`)
    .set(operator)
    .send({ ...profile(externalId), role })
    .expect(200);
const putMember = (group: string, externalId: string, role: string) =>
  http()
    .put(`/v1/operator/groups/${group}/principals/${externalId}`)
    .set(operator)
    .send({ ...profile(externalId), role })
    .expect(200);
const signIn = async (externalId: string): Promise<Session> => {
  const { token } = (
    await http().post(`/v1/operator/principals/${externalId}/sessions`).set(operator).expect(201)
  ).body;
  return sessionOf(
    await http().post('/v1/admin/session/exchange').set(onConsole()).send({ token }).expect(201),
  );
};

// The self-hosted instance's admin API, with a session or a key.
const self = () => http(selfHosted);
// The audit log route, and the events it lists.
interface Listed {
  id: string;
  occurredAt: string;
  event: string;
  action: string;
  actor: { credential: string; subject?: string; tokenId?: string; actor?: string } | null;
  details: Record<string, unknown>;
}
const log = (headers: Record<string, string>, query = '') =>
  http().get(`/v1/admin/audit-log${query}`).set(headers);
const items = async (headers: Record<string, string>, query = '') =>
  (await log(headers, query).expect(200)).body.items as Listed[];

beforeAll(async () => {
  await server.query(`drop database if exists ${NAME} with (force)`);
  await server.query(`drop role if exists ${OWNER_ROLE}`);
  await server.query(
    `create role ${OWNER_ROLE} login nosuperuser nobypassrls password '${OWNER_PASSWORD}'`,
  );
  await server.query(`create database ${NAME} owner ${OWNER_ROLE}`);
  const superuser = new URL(testDatabaseUrl());
  superuser.pathname = `/${NAME}`;
  const owner = new URL(superuser);
  owner.username = OWNER_ROLE;
  owner.password = OWNER_PASSWORD;
  await runMigrations({ url: owner.toString(), poolMax: 1 });
  await installJobsSchema(owner.toString());
  database = new Pool({ connectionString: superuser.toString(), max: 1 });
  const env = {
    NODE_ENV: 'test',
    DATABASE_URL: owner.toString(),
    DATABASE_POOL_MAX: '4',
    ADMIN_SECRET,
    AUTH_SECRET: 'admin-keys-test-auth-secret-0123456789',
    ENCRYPTION_KEY: Buffer.alloc(32, 5).toString('base64'),
    CONSOLE_HOST,
    LOG_LEVEL: 'fatal',
  };
  app = await createApp(
    loadApiConfig({ ...env, OPERATOR_API_KEY: OPERATOR_KEY, CONSOLE_PLATFORM_URL: PLATFORM_URL }),
  );
  selfHosted = await createApp(loadApiConfig(env));
  await Promise.all([app.init(), selfHosted.init()]);
});

afterAll(async () => {
  await Promise.all([app?.close(), selfHosted?.close()]);
  if (database) {
    await closePool(database);
  }
  await server.query(`drop database if exists ${NAME} with (force)`);
  await server.query(`drop role if exists ${OWNER_ROLE}`);
  await server.end();
});

describe('admin API keys of a self-hosted instance (ADR-024)', () => {
  let owner: Session;
  let ownerId: string;

  beforeAll(async () => {
    const token = (await selfHosted.get(IssueSetupToken).execute())!.token;
    const setup = await self()
      .post('/v1/admin/setup')
      .set(onConsole())
      .send({ ...OWNER, token })
      .expect(201);
    owner = sessionOf(setup);
    ownerId = setup.body.admin.id as string;
  });

  // An admin of the default application, added by the owner, signed in.
  const addAdmin = async (email: string, role: string) => {
    const created = await self()
      .post('/v1/admin/admins')
      .set(onConsole(owner))
      .send({ email, name: email, role, password: PASSWORD })
      .expect(201);
    const session = sessionOf(
      await self()
        .post('/v1/admin/session')
        .set(onConsole())
        .send({ email, password: PASSWORD })
        .expect(201),
    );
    return { id: created.body.id as string, session };
  };

  it('is created with a console session, shown once, stored as a hash, read-only by default', async () => {
    const created = await self().post('/v1/admin/admin-keys').set(onConsole(owner)).send({
      name: ' MCP server ',
    });
    expect(created.status).toBe(201);
    expect(created.headers['cache-control']).toBe('no-store');
    const key = created.body;
    expect(key.secret).toMatch(/^pak_[0-9a-hjkmnp-tv-z]{40}$/);
    expect(key).toMatchObject({
      id: expect.stringMatching(/^adk_/),
      name: 'MCP server',
      prefix: key.secret.slice(0, 12),
      status: 'active',
      createdBy: { id: ownerId, email: OWNER.email, name: OWNER.name },
      expiresAt: null,
      lastUsedAt: null,
      revokedAt: null,
    });
    // The read scopes of the owner's role that a key may hold: never the admins', the admin
    // keys' nor a delegation.
    expect(key.scopes.length).toBeGreaterThan(8);
    expect(key.scopes.every((scope: string) => scope.endsWith('.read'))).toBe(true);
    expect(key.scopes).toContain('admin.audit.read');
    for (const refused of ['admin.admins.read', 'admin.admin-keys.read']) {
      expect(key.scopes).not.toContain(refused);
    }
    expect(key.usableScopes).toEqual(key.scopes);
    // At rest: its SHA-256 only, in the default application, created by the owner.
    const [stored] = await rows(`select * from admin_api_keys where id = $1`, [key.id]);
    expect(stored).toMatchObject({
      application_id: DEFAULT_APPLICATION_ID,
      created_by: ownerId,
      prefix: key.prefix,
      hash: createHash('sha256').update(key.secret).digest('hex'),
    });
    expect(JSON.stringify(stored)).not.toContain(key.secret);
    // Listed, never with its secret or its hash.
    const listed = (await self().get('/v1/admin/admin-keys').set(onConsole(owner)).expect(200)).body
      .items as Record<string, unknown>[];
    const item = listed.find((entry) => entry.id === key.id)!;
    expect(item).toMatchObject({ prefix: key.prefix, status: 'active', scopes: key.scopes });
    expect(item).not.toHaveProperty('secret');
    expect(item).not.toHaveProperty('hash');
    // The creation is a delegation recorded with what was granted, never the secret.
    const [event] = await rows(
      `select credential, subject, details, request_application_id from security_audit_events
       where event = 'admin_key.created' and details->>'adminKeyId' = $1`,
      [key.id],
    );
    expect(event).toMatchObject({
      credential: 'admin_session',
      subject: ownerId,
      request_application_id: DEFAULT_APPLICATION_ID,
      details: expect.objectContaining({ prefix: key.prefix, grantedScopes: key.scopes }),
    });
    const leaked = await rows(
      `select count(*)::int as n from security_audit_events where row_to_json(security_audit_events)::text like $1`,
      [`%${key.secret.slice(12)}%`],
    );
    expect(leaked[0].n).toBe(0);
  });

  it('opens the admin routes its scopes hold, as a bearer on the console host, and notes its use', async () => {
    const key = await keyIn(onConsole(owner), {
      name: 'Catalog reader',
      scopes: ['admin.catalog.read'],
    });
    for (const instance of [selfHosted, app]) {
      // oxlint-disable-next-line no-await-in-loop
      await reads(withKey(key.secret), instance).expect(200);
      // oxlint-disable-next-line no-await-in-loop
      const refused = await writes(withKey(key.secret), instance).expect(403);
      expect(refused.body.code).toBe('INSUFFICIENT_SCOPE');
    }
    // The admin API answers on the console's host only.
    await http(selfHosted)
      .get('/v1/admin/catalog/products')
      .set({ authorization: `Bearer ${key.secret}` })
      .expect(404);
    const [{ last_used_at: lastUsedAt }] = await rows(
      `select last_used_at from admin_api_keys where id = $1`,
      [key.id],
    );
    expect(lastUsedAt).toBeInstanceOf(Date);
    // Refreshed at most every five minutes: a second use writes nothing.
    await reads(withKey(key.secret)).expect(200);
    const [again] = await rows(`select last_used_at from admin_api_keys where id = $1`, [key.id]);
    expect(again.last_used_at).toEqual(lastUsedAt);
  });

  it('takes only valid scopes an admin key may hold, a name and a future expiry', async () => {
    for (const body of [
      { name: 'Admins', scopes: ['admin.admins.read'] },
      { name: 'Keys', scopes: ['admin.admin-keys.manage'] },
      { name: 'Runtime keys', scopes: ['admin.api-keys.manage'] },
      { name: 'Delegation', scopes: ['admin.api-keys.grant.users.act'] },
      { name: 'Runtime', scopes: ['users.act'] },
      { name: 'None', scopes: [] },
      { name: ' ', scopes: ['admin.catalog.read'] },
      { name: 'Past', scopes: ['admin.catalog.read'], expiresAt: '2020-01-01T00:00:00Z' },
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const refused = await self().post('/v1/admin/admin-keys').set(onConsole(owner)).send(body);
      expect([body.name, refused.status, refused.body.code]).toEqual([
        body.name,
        400,
        'INVALID_REQUEST',
      ]);
    }
  });

  it('is neither created nor listed by a read-only admin', async () => {
    const reader = await addAdmin('reader@example.test', 'read-only');
    for (const response of [
      await self()
        .post('/v1/admin/admin-keys')
        .set(onConsole(reader.session))
        .send({ name: 'Mine', scopes: ['admin.catalog.read'] }),
      await self().get('/v1/admin/admin-keys').set(onConsole(reader.session)),
      await self().get('/v1/admin/audit-log').set(onConsole(reader.session)),
    ]) {
      expect([response.status, response.body.code]).toEqual([403, 'INSUFFICIENT_SCOPE']);
    }
  });

  it('is created, listed and revoked by no bearer credential, itself included', async () => {
    const key = await keyIn(onConsole(owner), {
      name: 'Everything',
      scopes: ['admin.catalog.read', 'admin.webhooks.manage', 'admin.api-keys.read'],
    });
    const before = await rows(`select count(*)::int as n from admin_api_keys`);
    for (const credential of [key.secret, ADMIN_SECRET]) {
      for (const send of [
        () => self().post('/v1/admin/admin-keys').set(withKey(credential)).send({ name: 'Child' }),
        () => self().get('/v1/admin/admin-keys').set(withKey(credential)),
        () => self().delete(`/v1/admin/admin-keys/${key.id}`).set(withKey(credential)),
      ]) {
        // oxlint-disable-next-line no-await-in-loop
        const response = await send();
        expect([response.status, response.body.code]).toEqual([401, 'UNAUTHENTICATED']);
      }
    }
    expect(await rows(`select count(*)::int as n from admin_api_keys`)).toEqual(before);
    expect(
      (await rows(`select revoked_at from admin_api_keys where id = $1`, [key.id]))[0].revoked_at,
    ).toBeNull();
  });

  it('never opens the deny-list, even holding its scopes, nor a session, runtime or operator route', async () => {
    const key = await keyIn(onConsole(owner), {
      name: 'Wide',
      scopes: ['admin.webhooks.manage', 'admin.webhooks.read', 'admin.api-keys.read'],
    });
    // A row changed by hand to hold the refused scopes opens nothing more.
    await database.query(
      `update admin_api_keys set scopes = scopes || array['admin.admins.read', 'admin.admins.manage',
         'admin.admin-keys.manage', 'admin.api-keys.manage'] where id = $1`,
      [key.id],
    );
    const refused = [
      () => self().get('/v1/admin/admins'),
      () =>
        self().post('/v1/admin/admins').send({
          email: 'sneaky@example.test',
          name: 'Sneaky',
          role: 'owner',
          password: PASSWORD,
        }),
      () => self().patch(`/v1/admin/admins/${ownerId}`).send({ role: 'read-only' }),
      () => self().delete(`/v1/admin/admins/${ownerId}`),
      () =>
        self()
          .post('/v1/admin/api-keys')
          .send({ name: 'Backend', scopes: ['users.act'] }),
      () =>
        self()
          .patch('/v1/admin/api-keys/key_01jbz3k6w0q8m2v4t6y8a0c2e4')
          .send({ scopes: ['users.act'] }),
      () => self().delete('/v1/admin/api-keys/key_01jbz3k6w0q8m2v4t6y8a0c2e4'),
      // About the instance as a whole (ADR-022 § 8), on a self-hosted instance.
      () => self().put('/v1/admin/webhooks/settings').send({ allowPrivateAddresses: true }),
    ];
    for (const send of refused) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await send().set(withKey(key.secret));
      expect([response.status, response.body.code]).toEqual([403, 'ADMIN_KEY_NOT_ALLOWED']);
    }
    // Nothing changed: no admin, no runtime key, the owner still owner.
    expect(await rows(`select email, role from admins order by email`)).toEqual([
      { email: 'owner@example.test', role: 'owner' },
      { email: 'reader@example.test', role: 'read-only' },
    ]);
    expect(await rows(`select count(*)::int as n from api_keys`)).toEqual([{ n: 0 }]);
    // Each refusal is recorded as the key, with the scope the route requires.
    const denied = await rows(
      `select required_scope from security_audit_events
       where event = 'admin.access_denied' and credential = 'admin_key' and token_id = $1`,
      [key.id],
    );
    expect(denied).toHaveLength(refused.length);
    // Listing the runtime API keys shows no secret: open with its scope.
    await self().get('/v1/admin/api-keys').set(withKey(key.secret)).expect(200);
    // The console's session routes, the runtime API and the operator API never read it.
    for (const send of [
      () => self().get('/v1/admin/me'),
      () => self().get('/v1/admin/session'),
      () => self().delete('/v1/admin/session'),
      () =>
        self()
          .put('/v1/admin/session/password')
          .send({ currentPassword: PASSWORD, newPassword: `${PASSWORD}!` }),
      () => http().get('/v1/auth/oauth/providers'),
      () => http().get('/v1/operator/principals/anyone/applications'),
      () => http().delete(`/v1/operator/principals/anyone`),
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await send().set(withKey(key.secret));
      expect([response.status, response.body.code]).toEqual([401, 'UNAUTHENTICATED']);
    }
    // A runtime key never opens the admin API either.
    const runtime = (
      await self()
        .post('/v1/admin/api-keys')
        .set(onConsole(owner))
        .send({ name: 'Backend', scopes: ['auth.flows'] })
        .expect(201)
    ).body.secret as string;
    const runtimeOnAdmin = await reads(withKey(runtime), selfHosted).expect(401);
    expect(runtimeOnAdmin.body.code).toBe('UNAUTHENTICATED');
  });

  it('stops when revoked or expired, answering exactly like an unknown key', async () => {
    const unknown = answer(await reads(withKey(UNKNOWN_KEY)));
    expect(unknown).toMatchObject({ status: 401, body: { code: 'UNAUTHENTICATED' } });
    const revoked = await keyIn(onConsole(owner), {
      name: 'Revoked',
      scopes: ['admin.catalog.read'],
    });
    await reads(withKey(revoked.secret)).expect(200);
    await self().delete(`/v1/admin/admin-keys/${revoked.id}`).set(onConsole(owner)).expect(204);
    expect(answer(await reads(withKey(revoked.secret)))).toEqual(unknown);
    // Revoking again keeps the first date; an unknown id is not found.
    const [{ revoked_at: first }] = await rows(
      `select revoked_at from admin_api_keys where id = $1`,
      [revoked.id],
    );
    await self().delete(`/v1/admin/admin-keys/${revoked.id}`).set(onConsole(owner)).expect(204);
    expect(
      (await rows(`select revoked_at from admin_api_keys where id = $1`, [revoked.id]))[0]
        .revoked_at,
    ).toEqual(first);
    const missing = await self()
      .delete('/v1/admin/admin-keys/adk_01jbz3k6w0q8m2v4t6y8a0c2e4')
      .set(onConsole(owner))
      .expect(404);
    expect(missing.body.code).toBe('ADMIN_KEY_NOT_FOUND');

    const expiring = await keyIn(onConsole(owner), {
      name: 'Expiring',
      scopes: ['admin.catalog.read'],
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    await reads(withKey(expiring.secret)).expect(200);
    await database.query(
      `update admin_api_keys set expires_at = now() - interval '1 minute' where id = $1`,
      [expiring.id],
    );
    expect(answer(await reads(withKey(expiring.secret)))).toEqual(unknown);
    const listed = (await self().get('/v1/admin/admin-keys').set(onConsole(owner)).expect(200)).body
      .items as { id: string; status: string; usableScopes: string[] }[];
    expect(listed.find((item) => item.id === revoked.id)).toMatchObject({
      status: 'revoked',
      usableScopes: [],
    });
    expect(listed.find((item) => item.id === expiring.id)).toMatchObject({
      status: 'expired',
      usableScopes: [],
    });
  });

  it("follows its creator's role at each request: demoted, promoted again, removed", async () => {
    const writer = await addAdmin('writer@example.test', 'admin');
    const key = await keyIn(onConsole(writer.session), {
      name: 'Writer CI',
      scopes: ['admin.catalog.read', 'admin.catalog.write'],
    });
    await writes(withKey(key.secret)).expect(400);
    const usable = async () =>
      (
        (await self().get('/v1/admin/admin-keys').set(onConsole(owner)).expect(200)).body.items as {
          id: string;
          status: string;
          usableScopes: string[];
          createdBy: unknown;
        }[]
      ).find((item) => item.id === key.id)!;
    await self()
      .patch(`/v1/admin/admins/${writer.id}`)
      .set(onConsole(owner))
      .send({ role: 'read-only' })
      .expect(200);
    expect((await writes(withKey(key.secret)).expect(403)).body.code).toBe('INSUFFICIENT_SCOPE');
    await reads(withKey(key.secret)).expect(200);
    expect(await usable()).toMatchObject({
      status: 'active',
      usableScopes: ['admin.catalog.read'],
    });
    // The key's own scopes were never changed: the role gives them back.
    await self()
      .patch(`/v1/admin/admins/${writer.id}`)
      .set(onConsole(owner))
      .send({ role: 'admin' })
      .expect(200);
    await writes(withKey(key.secret)).expect(400);
    // Removed from the instance: the key names nobody, is refused, and stays listed.
    await self().delete(`/v1/admin/admins/${writer.id}`).set(onConsole(owner)).expect(204);
    expect(answer(await reads(withKey(key.secret)))).toEqual(
      answer(await reads(withKey(UNKNOWN_KEY))),
    );
    expect(await usable()).toMatchObject({
      status: 'creator_removed',
      usableScopes: [],
      createdBy: null,
    });
  });

  it("keeps each admin's sales emails, with a console session only (#544)", async () => {
    const notifications = '/v1/admin/me/notifications';
    const initial = await self().get(notifications).set(onConsole(owner)).expect(200);
    expect(initial.body).toEqual({
      events: {
        'subscription.started': false,
        'subscription.renewed': false,
        'subscription.canceled': false,
        'subscription.past_due': false,
        'purchase.completed': false,
        'purchase.refunded': false,
      },
    });
    const updated = await self()
      .put(notifications)
      .set(onConsole(owner))
      .send({ events: { 'subscription.canceled': true } })
      .expect(200);
    expect(updated.body.events).toMatchObject({
      'subscription.canceled': true,
      'purchase.completed': false,
    });
    await self()
      .put(notifications)
      .set(onConsole(owner))
      .send({ events: { 'member.joined': true } })
      .expect(400);
    // A read-only admin reads the sales: theirs are their own.
    const reader = await addAdmin('notified-reader@example.test', 'read-only');
    const readers = await self()
      .put(notifications)
      .set(onConsole(reader.session))
      .send({ events: { 'purchase.completed': true } })
      .expect(200);
    expect(readers.body.events).toMatchObject({
      'subscription.canceled': false,
      'purchase.completed': true,
    });
    expect(
      (await self().get(notifications).set(onConsole(owner)).expect(200)).body.events[
        'purchase.completed'
      ],
    ).toBe(false);
    // No bearer credential: a key names no admin.
    const key = (
      await self().post('/v1/admin/admin-keys').set(onConsole(owner)).send({ name: 'Sales' })
    ).body.secret as string;
    expect((await self().get(notifications).set(withKey(key))).status).not.toBe(200);
    await self().get(notifications).set(onConsole()).expect(401);
  });

  it('is counted with the authentication failures of the calling service', async () => {
    for (let attempt = 0; attempt < 21; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await reads(withKey(`pak_${String(attempt).padStart(40, '1')}`)).expect(401);
    }
    // Counted after the answer is sent.
    let recorded: unknown[] = [];
    for (let wait = 0; wait < 50 && recorded.length === 0; wait += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 100));
      // oxlint-disable-next-line no-await-in-loop
      recorded = await rows(
        `select details from security_audit_events where event = 'authentication.failures_exceeded'
         and details->>'kind' = 'caller'`,
      );
    }
    expect(recorded.length).toBeGreaterThan(0);
  });
});

describe('admin API keys of an operated instance: one application each (ADR-024)', () => {
  let first: string;
  let second: string;
  let ada: Session;
  let bob: Session;
  let adaId: string;
  let adaKey: Awaited<ReturnType<typeof keyIn>>;
  let bobKey: Awaited<ReturnType<typeof keyIn>>;

  beforeAll(async () => {
    first = await createOwned('first', 'ada');
    second = await createOwned('second', 'bob');
    [ada, bob] = await Promise.all([signIn('ada'), signIn('bob')]);
    adaId = (await rows(`select id from admins where external_id = 'ada'`))[0].id as string;
    adaKey = await keyIn(inApplication(ada, first), {
      name: 'Ada CI',
      scopes: ['admin.catalog.read', 'admin.audit.read'],
    });
    bobKey = await keyIn(inApplication(bob, second), {
      name: 'Bob CI',
      scopes: ['admin.catalog.read'],
    });
  });

  it('acts for its own application, and for no other whatever is named', async () => {
    expect(
      await rows(`select id, application_id, created_by from admin_api_keys where id = any($1)`, [
        [adaKey.id, bobKey.id],
      ]),
    ).toEqual(
      expect.arrayContaining([
        { id: adaKey.id, application_id: first, created_by: adaId },
        { id: bobKey.id, application_id: second, created_by: expect.any(String) },
      ]),
    );
    await reads(withKey(adaKey.secret)).expect(200);
    await reads(withKey(adaKey.secret, first)).expect(200);
    const unknown = answer(await reads(withKey(UNKNOWN_KEY, first)));
    // Another application named, the default one included, or another application's key.
    for (const [secret, named] of [
      [adaKey.secret, second],
      [adaKey.secret, DEFAULT_APPLICATION_ID],
      [bobKey.secret, first],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop
      expect(answer(await reads(withKey(secret, named)))).toEqual(unknown);
    }
    // Its own application's rows only: a product created in the second one is not read.
    await http()
      .post('/v1/admin/catalog/products')
      .set({ ...inApplication(bob, second) })
      .send({ key: 'second-only', name: 'Second only', kind: 'plan' });
    const products = (await reads(withKey(adaKey.secret)).expect(200)).body;
    expect(JSON.stringify(products)).not.toContain('second-only');
  });

  it('is listed and revoked in its application only', async () => {
    const ids = async (session: Session, application: string) =>
      (
        (await listKeys(inApplication(session, application)).expect(200)).body.items as {
          id: string;
        }[]
      ).map((item) => item.id);
    expect(await ids(ada, first)).toEqual([adaKey.id]);
    expect(await ids(bob, second)).toEqual([bobKey.id]);
    const elsewhere = await revokeKey(inApplication(bob, second), adaKey.id).expect(404);
    expect(elsewhere.body.code).toBe('ADMIN_KEY_NOT_FOUND');
    await reads(withKey(adaKey.secret)).expect(200);
  });

  it('meets the operated instance as a developer does: nothing instance-level, no operator API', async () => {
    const instanceLevel = await http()
      .put('/v1/admin/webhooks/settings')
      .set(withKey(adaKey.secret))
      .send({ allowPrivateAddresses: true })
      .expect(404);
    expect(instanceLevel.body.code).toBe('NOT_ON_OPERATED_INSTANCE');
    await http()
      .get('/v1/operator/principals/ada/applications')
      .set({ authorization: `Bearer ${adaKey.secret}` })
      .expect(401);
  });

  it("follows the creator's role in the application's group at each request", async () => {
    await http().put('/v1/operator/groups/team').set(operator).send({ name: 'Team' }).expect(200);
    await putMember('team', 'gus', 'owner');
    const grouped = (
      await http()
        .post('/v1/operator/applications')
        .set(operator)
        .send({ slug: 'grouped', name: 'Grouped', group: { externalId: 'team' } })
        .expect(201)
    ).body.id as string;
    await putMember('team', 'gil', 'admin');
    // Gil keeps a role elsewhere: taken out of the group, they are not removed from the instance.
    await putDirect(first, 'gil', 'read-only');
    const [gus, gil] = await Promise.all([signIn('gus'), signIn('gil')]);
    const key = await keyIn(inApplication(gil, grouped), {
      name: 'Gil CI',
      scopes: ['admin.catalog.read', 'admin.catalog.write'],
    });
    await writes(withKey(key.secret)).expect(400);
    await putMember('team', 'gil', 'read-only');
    expect((await writes(withKey(key.secret)).expect(403)).body.code).toBe('INSUFFICIENT_SCOPE');
    await reads(withKey(key.secret)).expect(200);
    await putMember('team', 'gil', 'admin');
    await writes(withKey(key.secret)).expect(400);
    // Out of the group: no role in the application any more, the key stops at the next request,
    // although gil still administers another application.
    await http().delete('/v1/operator/groups/team/principals/gil').set(operator).expect(204);
    expect(answer(await reads(withKey(key.secret)))).toEqual(
      answer(await reads(withKey(UNKNOWN_KEY))),
    );
    const listed = (await listKeys(inApplication(gus, grouped)).expect(200)).body.items as {
      id: string;
      status: string;
      createdBy: { name: string } | null;
    }[];
    expect(listed.find((item) => item.id === key.id)).toMatchObject({
      status: 'creator_removed',
      createdBy: { name: 'gil' },
    });
    // A role given back in the group gives the key back: nothing was revoked.
    await putMember('team', 'gil', 'admin');
    await reads(withKey(key.secret)).expect(200);
  });

  it('is recorded as its own actor, created by its admin, for its application', async () => {
    const events = await rows(
      `select credential, subject, actor, token_id, request_application_id, required_scope
       from security_audit_events where token_id = $1 and event = 'admin.operation'`,
      [adaKey.id],
    );
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      expect(event).toEqual({
        credential: 'admin_key',
        subject: adaId,
        actor: adaKey.prefix,
        token_id: adaKey.id,
        request_application_id: first,
        required_scope: 'admin.catalog.read',
      });
    }
  });

  describe('the audit log route (ADR-024 § 8)', () => {
    it("reads the application's events only, newest first, with the key as actor", async () => {
      const listed = await items(inApplication(ada, first), '?limit=100');
      expect(listed.length).toBeGreaterThan(3);
      const times = listed.map((item) => item.occurredAt);
      expect(times).toEqual(times.toSorted().toReversed());
      expect(listed.find((item) => item.actor?.tokenId === adaKey.id)).toMatchObject({
        actor: { credential: 'admin_key', subject: adaId, actor: adaKey.prefix },
      });
      // Nothing of the second application: neither its key nor its admin.
      const bobId = (await rows(`select id from admins where external_id = 'bob'`))[0].id;
      expect(
        listed.filter((item) => item.actor?.tokenId === bobKey.id || item.actor?.subject === bobId),
      ).toEqual([]);
      const theirs = await items(inApplication(bob, second), '?limit=100');
      expect(theirs.some((item) => item.details.adminKeyId === bobKey.id)).toBe(true);
      expect(theirs.filter((item) => item.actor?.tokenId === adaKey.id)).toEqual([]);
      // Nothing about the instance as a whole: the sign-ins, the operator's operations.
      expect(
        listed.filter(
          (item) => item.event.startsWith('operator.') || item.event === 'admin.signed_in',
        ),
      ).toEqual([]);
    });

    it('pages through the same events the whole list holds', async () => {
      const whole = await items(inApplication(ada, first), '?limit=100');
      const paged: Listed[] = [];
      let cursor: string | null = null;
      do {
        // oxlint-disable-next-line no-await-in-loop
        const page: request.Response = await log(
          inApplication(ada, first),
          `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        ).expect(200);
        expect(page.body.items.length).toBeLessThanOrEqual(2);
        paged.push(...(page.body.items as Listed[]));
        cursor = page.body.pageInfo.nextCursor as string | null;
      } while (cursor !== null);
      // The reads above were recorded meanwhile: the walk holds the whole list it started from.
      expect(paged.map((item) => item.id).slice(-whole.length)).toEqual(
        whole.map((item) => item.id).slice(-paged.length),
      );
      expect(new Set(paged.map((item) => item.id)).size).toBe(paged.length);
      expect((await log(inApplication(ada, first), '?cursor=nonsense').expect(400)).body.code).toBe(
        'INVALID_REQUEST',
      );
    });

    it('filters by actor, event, action and time range', async () => {
      const byKey = await items(inApplication(ada, first), `?actor=${adaKey.id}`);
      expect(byKey.length).toBeGreaterThan(0);
      expect(byKey.every((item) => item.actor?.tokenId === adaKey.id)).toBe(true);
      const byAdmin = await items(inApplication(ada, first), `?actor=${adaId}`);
      expect(byAdmin.every((item) => item.actor?.subject === adaId)).toBe(true);
      // What the admin did, and what the keys they created did.
      expect(byAdmin.some((item) => item.actor?.credential === 'admin_session')).toBe(true);
      expect(byAdmin.some((item) => item.actor?.credential === 'admin_key')).toBe(true);
      const created = await items(inApplication(ada, first), '?event=admin_key.created');
      expect(created.map((item) => item.details.adminKeyId)).toContain(adaKey.id);
      expect(created.every((item) => item.event === 'admin_key.created')).toBe(true);
      const action = 'GET /v1/admin/catalog/products';
      const byAction = await items(
        inApplication(ada, first),
        `?action=${encodeURIComponent(action)}`,
      );
      expect(byAction.length).toBeGreaterThan(0);
      expect(byAction.every((item) => item.action === action)).toBe(true);
      expect(await items(inApplication(ada, first), '?to=2020-01-01')).toEqual([]);
      const recent = await items(
        inApplication(ada, first),
        `?from=${encodeURIComponent(new Date(Date.now() - 3_600_000).toISOString())}`,
      );
      expect(recent.length).toBeGreaterThan(0);
      for (const query of [
        '?from=2026-02-01&to=2026-01-01',
        '?actor=a%20b',
        '?event=Nope',
        '?limit=0',
      ]) {
        // oxlint-disable-next-line no-await-in-loop
        expect((await log(inApplication(ada, first), query).expect(400)).body.code).toBe(
          'INVALID_REQUEST',
        );
      }
    });

    it('is read with its own scope: a key holding it, not one without, nor a read-only admin', async () => {
      const read = await log(withKey(adaKey.secret)).expect(200);
      expect(read.body.items.length).toBeGreaterThan(0);
      const refused = await log(withKey(bobKey.secret)).expect(403);
      expect(refused.body.code).toBe('INSUFFICIENT_SCOPE');
      await putDirect(first, 'rita', 'read-only');
      const rita = await signIn('rita');
      expect((await log(inApplication(rita, first)).expect(403)).body.code).toBe(
        'INSUFFICIENT_SCOPE',
      );
      await log(withKey(adaKey.secret, second)).expect(401);
    });
  });

  it('stays listed, naming nobody, when the operator removes its creator from the instance', async () => {
    const carl = 'carl';
    await putDirect(first, carl, 'admin');
    const key = await keyIn(inApplication(await signIn(carl), first), {
      name: 'Carl CI',
      scopes: ['admin.catalog.read'],
    });
    await http().delete(`/v1/operator/principals/${carl}`).set(operator).expect(204);
    await reads(withKey(key.secret)).expect(401);
    const listed = (await listKeys(inApplication(ada, first)).expect(200)).body.items as {
      id: string;
      status: string;
      createdBy: unknown;
    }[];
    expect(listed.find((item) => item.id === key.id)).toMatchObject({
      status: 'creator_removed',
      createdBy: null,
    });
  });
});

// The operator's admin keys for a person (ADR-030).
const make = (application: string, externalId: string, body: object) =>
  http()
    .post(`/v1/operator/applications/${application}/principals/${externalId}/admin-keys`)
    .set(operator)
    .send(body);
const listMade = (externalId: string) =>
  http().get(`/v1/operator/principals/${externalId}/admin-keys`).set(operator);
const revokeMade = (application: string, id: string) =>
  http().delete(`/v1/operator/applications/${application}/admin-keys/${id}`).set(operator);
const agent = (grantId: string, scopes?: string[]) => ({
  name: 'Claude (connected through pilo.sh)',
  grantId,
  ...(scopes ? { scopes } : {}),
});

describe('admin API keys the operator makes for a person (ADR-030)', () => {
  let own: string;
  let shared: string;
  let dana: Session;

  beforeAll(async () => {
    own = await createOwned('agent-own', 'dana');
    shared = await createOwned('agent-shared', 'erin');
    await putDirect(shared, 'dana', 'read-only');
    dana = await signIn('dana');
  });

  it('makes a key of the person, within their role, once per authorization', async () => {
    const made = await make(own, 'dana', agent('grt_own_1', ['admin.catalog.read'])).expect(201);
    expect(made.headers['cache-control']).toBe('no-store');
    expect(made.body).toMatchObject({
      applicationId: own,
      grantId: 'grt_own_1',
      origin: 'operator',
      scopes: ['admin.catalog.read'],
      usableScopes: ['admin.catalog.read'],
      status: 'active',
      createdBy: { email: 'dana@example.test', name: 'dana' },
    });
    const secret = made.body.secret as string;
    expect(secret).toMatch(/^pak_/);
    await reads(withKey(secret)).expect(200);
    expect((await writes(withKey(secret)).expect(403)).body.code).toBe('INSUFFICIENT_SCOPE');
    expect(
      await rows(
        `select application_id, origin, grant_id, created_by = (select id from admins where external_id = 'dana') as by_dana
         from admin_api_keys where id = $1`,
        [made.body.id],
      ),
    ).toEqual([{ application_id: own, origin: 'operator', grant_id: 'grt_own_1', by_dana: true }]);

    // The authorization is spent: nothing more is made with it.
    const again = await make(own, 'dana', agent('grt_own_1')).expect(409);
    expect(again.body.code).toBe('ADMIN_KEY_GRANT_TAKEN');
    expect(
      await rows(`select count(*)::int as n from admin_api_keys where grant_id = 'grt_own_1'`),
    ).toEqual([{ n: 1 }]);
    // Their role in the shared application holds no write: neither may the key.
    const beyond = await make(shared, 'dana', agent('grt_shared_1', ['admin.catalog.write']));
    expect(beyond.status).toBe(403);
    expect(beyond.body.code).toBe('INSUFFICIENT_SCOPE');
    // Nobody known, or an application they do not administer.
    expect((await make(own, 'nobody-known', agent('grt_x')).expect(404)).body.code).toBe(
      'PRINCIPAL_NOT_FOUND',
    );
    const elsewhere = await createOwned('agent-elsewhere', 'frank');
    expect((await make(elsewhere, 'dana', agent('grt_x')).expect(404)).body.code).toBe(
      'APPLICATION_NOT_FOUND',
    );
    // The console lists it among the application's keys, as the operator's.
    const listed = (await listKeys(inApplication(dana, own)).expect(200)).body.items as {
      id: string;
      origin: string;
    }[];
    expect(listed.find((item) => item.id === made.body.id)?.origin).toBe('operator');
  });

  it("lists the operator's keys of the person across their applications, never a secret", async () => {
    const readOnly = await make(shared, 'dana', agent('grt_shared_2')).expect(201);
    expect(readOnly.body.scopes).toEqual(
      expect.not.arrayContaining(['admin.catalog.write', 'admin.billing.write']),
    );
    // A key Dana created herself in the console is not the operator's business.
    const consoleKey = await keyIn(inApplication(dana, own), { name: 'Dana CI' });

    const made = (await listMade('dana').expect(200)).body.items as {
      id: string;
      applicationId: string;
      grantId: string;
    }[];
    expect(made.map(({ applicationId, grantId }) => [applicationId, grantId])).toEqual(
      expect.arrayContaining([
        [own, 'grt_own_1'],
        [shared, 'grt_shared_2'],
      ]),
    );
    expect(made.map(({ id }) => id)).not.toContain(consoleKey.id);
    // The visible prefix only, never the secret.
    expect(JSON.stringify(made)).not.toContain(readOnly.body.secret as string);
    expect(JSON.stringify(made)).not.toContain('"secret"');
    expect((await listMade('nobody-known').expect(200)).body).toEqual({ items: [] });
  });

  it('revokes a key it made, at once, and never one created in the console', async () => {
    const made = (await make(own, 'dana', agent('grt_own_3')).expect(201)).body;
    const consoleKey = await keyIn(inApplication(dana, own), { name: 'Dana script' });

    expect((await revokeMade(own, consoleKey.id).expect(404)).body.code).toBe(
      'ADMIN_KEY_NOT_FOUND',
    );
    await revokeMade(shared, made.id).expect(404);
    await reads(withKey(consoleKey.secret)).expect(200);

    await revokeMade(own, made.id).expect(204);
    await reads(withKey(made.secret)).expect(401);
    const listed = (await listMade('dana').expect(200)).body.items as {
      id: string;
      status: string;
    }[];
    expect(listed.find((item) => item.id === made.id)?.status).toBe('revoked');
  });

  it('answers the operator key only', async () => {
    const made = (await make(own, 'dana', agent('grt_own_4')).expect(201)).body;
    for (const headers of [
      { authorization: `Bearer ${made.secret}` },
      { authorization: `Bearer ${ADMIN_SECRET}` },
      onConsole(dana),
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      await http().get('/v1/operator/principals/dana/admin-keys').set(headers).expect(401);
    }
  });
});
