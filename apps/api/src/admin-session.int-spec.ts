import 'reflect-metadata';
import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { IssueSetupToken } from '@pilo/admins';
import { loadApiConfig } from '@pilo/config';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { createApp } from './app.js';

// The console's admins and their sessions (ADR-015 § 4), end to end: first run with the setup
// token, sign-in, the admin API through the session cookie with its CSRF token, roles, sign-out,
// expiry, the console's host, and the security audit. An instance without ADMIN_SECRET.
const CONSOLE_HOST = 'admin.example.test';
const COOKIE = '__Host-platform-console';
const OWNER = { email: 'Owner@Example.test', name: 'Ada Owner', password: 'correct horse battery' };

let app: INestApplication;
const pool = new Pool({ connectionString: testDatabaseUrl(), max: 1 });

// Requests to the console's host, with an optional session cookie and CSRF token.
const http = () => request(app.getHttpServer());
const onConsole = (session?: { cookie: string; csrfToken?: string }) => ({
  host: CONSOLE_HOST,
  ...(session ? { cookie: `${COOKIE}=${session.cookie}` } : {}),
  ...(session?.csrfToken ? { 'x-csrf-token': session.csrfToken } : {}),
});

// The session cookie a response sets, with its attributes.
const setCookieOf = (response: request.Response) =>
  ([] as string[])
    .concat(response.headers['set-cookie'] ?? [])
    .find((value) => value.startsWith(`${COOKIE}=`));
const sessionOf = (response: request.Response) => ({
  cookie: setCookieOf(response)!
    .split(';')[0]!
    .slice(COOKIE.length + 1),
  csrfToken: response.body.csrfToken as string,
});

const issueSetupToken = async (configured?: string) =>
  (await app.get(IssueSetupToken).execute(configured))?.token ?? null;
const signIn = (email: string, password: string) =>
  http().post('/v1/admin/session').set(onConsole()).send({ email, password });
const auditEvents = async (event: string) =>
  (
    await pool.query(
      'select result, status, credential, subject, token_id, details from security_audit_events where event = $1 order by occurred_at',
      [event],
    )
  ).rows;

beforeAll(async () => {
  app = await createApp(
    loadApiConfig({
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl(),
      AUTH_SECRET: 'admin-session-test-auth-secret-0123456789',
      ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      CONSOLE_HOST,
      LOG_LEVEL: 'fatal',
    }),
    loadAdminTrustPolicy(),
  );
  await app.init();
  await truncateAllTables(pool);
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe('console sessions (ADR-015 § 4)', () => {
  let owner: { cookie: string; csrfToken: string };

  it('creates the owner once, with a setup token only', async () => {
    expect((await http().get('/v1/admin/setup').set(onConsole()).expect(200)).body).toEqual({
      required: true,
    });
    const token = await issueSetupToken();
    expect(token).toEqual(expect.any(String));
    // Another replica's token works as well.
    expect(await issueSetupToken()).not.toBe(token);
    // A token the operator set in SETUP_TOKEN is accepted too (#318), recorded once whatever the
    // replicas.
    const configured = 'a configured setup token of the operator, 32+';
    await issueSetupToken(configured);
    await issueSetupToken(configured);

    const refused = await http()
      .post('/v1/admin/setup')
      .set(onConsole())
      .send({ ...OWNER, token: 'not-the-token' })
      .expect(401);
    expect(refused.body.code).toBe('ADMIN_SETUP_TOKEN_INVALID');
    const tooShort = await http()
      .post('/v1/admin/setup')
      .set(onConsole())
      .send({ ...OWNER, token, password: 'short' })
      .expect(400);
    expect(tooShort.body.code).toBe('INVALID_REQUEST');

    // The configured token creates the owner; every token stops working then.
    const created = await http()
      .post('/v1/admin/setup')
      .set(onConsole())
      .send({ ...OWNER, token: configured })
      .expect(201);
    // Who signed in, without a role: theirs is per application (GET /v1/admin/me).
    expect(created.body).toEqual({
      admin: { id: expect.stringMatching(/^adm_/), email: 'owner@example.test', name: OWNER.name },
      csrfToken: expect.any(String),
      expiresAt: expect.any(String),
    });
    const cookie = setCookieOf(created)!;
    for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Expires=']) {
      expect(cookie).toContain(attribute);
    }
    expect(cookie).not.toMatch(/Domain=/i);
    owner = sessionOf(created);
    // Creating the owner is its first sign-in.
    expect(
      (
        await pool.query('select last_signed_in_at from admins where email = $1', [
          'owner@example.test',
        ])
      ).rows[0].last_signed_in_at,
    ).toBeInstanceOf(Date);

    // The token is spent, and no other one works or is issued any more.
    const reused = await http()
      .post('/v1/admin/setup')
      .set(onConsole())
      .send({ ...OWNER, email: 'other@example.test', token })
      .expect(409);
    expect(reused.body.code).toBe('ADMIN_SETUP_CLOSED');
    expect(await issueSetupToken()).toBeNull();
    expect((await pool.query('select count(*)::int as n from admin_setup_tokens')).rows[0].n).toBe(
      0,
    );
    expect((await http().get('/v1/admin/setup').set(onConsole()).expect(200)).body).toEqual({
      required: false,
    });
    // The password is stored hashed only.
    const { rows } = await pool.query('select password_hash from admins');
    expect(rows).toEqual([{ password_hash: expect.stringMatching(/^scrypt\$32768\$8\$1\$/) }]);
  });

  it('serves the admin API to the session, and requires its CSRF token to change anything', async () => {
    const session = await http().get('/v1/admin/session').set(onConsole(owner)).expect(200);
    expect(session.body).toEqual({
      admin: { id: expect.any(String), email: 'owner@example.test', name: 'Ada Owner' },
      csrfToken: owner.csrfToken,
      expiresAt: expect.any(String),
    });
    // The person and their applications (#326): always a list, the default one here.
    const me = await http().get('/v1/admin/me').set(onConsole(owner)).expect(200);
    expect(me.body).toEqual({
      id: expect.any(String),
      email: 'owner@example.test',
      name: 'Ada Owner',
      applications: [
        {
          id: 'app_00000000000000000000000000',
          slug: 'default',
          name: expect.any(String),
          role: 'owner',
          default: true,
        },
      ],
    });
    await http().get('/v1/admin/organizations/settings').set(onConsole(owner)).expect(200);

    const withoutCsrf = await http()
      .post('/v1/admin/early-access/profiles')
      .set(onConsole({ cookie: owner.cookie }))
      .send({ code: 'FOUNDER' })
      .expect(403);
    expect(withoutCsrf.body.code).toBe('CSRF_TOKEN_INVALID');
    await http()
      .post('/v1/admin/early-access/profiles')
      .set(onConsole({ cookie: owner.cookie, csrfToken: 'forged' }))
      .send({ code: 'FOUNDER' })
      .expect(403);
    await http()
      .post('/v1/admin/early-access/profiles')
      .set(onConsole(owner))
      .send({ code: 'FOUNDER' })
      .expect(201);

    // The admin's actions are attributed to the account and its session.
    const [operation] = (
      await pool.query(
        `select credential, subject, token_id from security_audit_events where action = 'POST /v1/admin/early-access/profiles' and result = 'success'`,
      )
    ).rows;
    expect(operation).toEqual({
      credential: 'admin_session',
      subject: session.body.admin.id,
      token_id: expect.stringMatching(/^ads_/),
    });
  });

  it('refuses the console and the admin API on any other host', async () => {
    for (const path of [
      '/v1/admin/setup',
      '/v1/admin/session',
      '/v1/admin/organizations/settings',
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await http()
        .get(path)
        .set({ ...onConsole(owner), host: 'api.example.test' })
        .expect(404);
      expect(response.body.code).toBe('NOT_FOUND');
    }
    const signInElsewhere = await http()
      .post('/v1/admin/session')
      .set({ host: 'api.example.test' })
      .send({ email: OWNER.email, password: OWNER.password })
      .expect(404);
    expect(setCookieOf(signInElsewhere)).toBeUndefined();
  });

  it('signs in with the right password only, answering the same for an unknown email', async () => {
    const wrong = await signIn(OWNER.email, 'not the password at all').expect(401);
    const unknown = await signIn('nobody@example.test', OWNER.password).expect(401);
    expect(wrong.body.code).toBe('ADMIN_CREDENTIALS_INVALID');
    expect(unknown.body).toMatchObject({ code: wrong.body.code, message: wrong.body.message });
    expect(setCookieOf(wrong)).toBeUndefined();

    const signedIn = await signIn('OWNER@Example.TEST', OWNER.password).expect(201);
    expect(signedIn.body.admin.email).toBe('owner@example.test');
    // A new session, beside the first one.
    expect(sessionOf(signedIn).cookie).not.toBe(owner.cookie);

    // Only JSON: a cross-site form cannot sign anyone in.
    await http()
      .post('/v1/admin/session')
      .set(onConsole())
      .type('form')
      .send({ email: OWNER.email, password: OWNER.password })
      .expect(415);

    expect(await auditEvents('admin.sign_in_failed')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          result: 'failure',
          status: 401,
          credential: null,
          details: { email: 'nobody@example.test' },
        }),
      ]),
    );
    expect(await auditEvents('admin.signed_in')).toEqual([
      expect.objectContaining({
        result: 'success',
        credential: 'admin_session',
        subject: signedIn.body.admin.id,
        details: { email: 'owner@example.test' },
      }),
    ]);
    // Refused setups are recorded too: a wrong token, then one used after the owner exists.
    expect(await auditEvents('admin.setup_completed')).toEqual([
      expect.objectContaining({ result: 'failure', status: 401, credential: null }),
      expect.objectContaining({ result: 'success', status: 201, credential: 'admin_session' }),
      expect.objectContaining({
        result: 'failure',
        status: 409,
        details: { email: 'other@example.test' },
      }),
    ]);
  });

  it('gives a read-only admin the reads only', async () => {
    // A read-only admin with the owner's password (admin management comes next, #112).
    await pool.query(
      `insert into admins (id, email, name, role, password_hash, created_at, updated_at)
       select 'adm_reader', 'reader@example.test', 'Reader', 'read-only', password_hash, now(), now()
       from admins where role = 'owner'`,
    );
    // An admin of the default application (#326).
    await pool.query(
      `insert into admin_memberships (admin_id, role, created_at) values ('adm_reader', 'read-only', now())`,
    );
    const reader = sessionOf(await signIn('reader@example.test', OWNER.password).expect(201));
    await http().get('/v1/admin/organizations/settings').set(onConsole(reader)).expect(200);
    await http().get('/v1/admin/early-access/profiles').set(onConsole(reader)).expect(200);
    const write = await http()
      .post('/v1/admin/early-access/profiles')
      .set(onConsole(reader))
      .send({ code: 'READER' })
      .expect(403);
    expect(write.body.code).toBe('INSUFFICIENT_SCOPE');
    expect(
      (
        await pool.query(
          `select credential, subject, required_scope from security_audit_events where event = 'admin.access_denied'`,
        )
      ).rows,
    ).toEqual([
      { credential: 'admin_session', subject: 'adm_reader', required_scope: 'admin.content.write' },
    ]);
    // Nor can it give a runtime scope to a new API key.
    await http()
      .post('/v1/admin/api-keys')
      .set(onConsole(reader))
      .send({ name: 'reader', scopes: ['usage.read'] })
      .expect(403);
  });

  it('ends a session at sign-out, when idle, and at its absolute expiry', async () => {
    const session = sessionOf(await signIn(OWNER.email, OWNER.password).expect(201));
    // Signing out is a change: it needs the CSRF token too.
    await http()
      .delete('/v1/admin/session')
      .set(onConsole({ cookie: session.cookie }))
      .expect(403);
    const signedOut = await http().delete('/v1/admin/session').set(onConsole(session)).expect(204);
    expect(setCookieOf(signedOut)).toMatch(/^__Host-platform-console=;.*Expires=Thu, 01 Jan 1970/);
    await http().get('/v1/admin/session').set(onConsole(session)).expect(401);
    expect(await auditEvents('admin.signed_out')).toEqual([
      expect.objectContaining({ result: 'success', status: 204, credential: 'admin_session' }),
    ]);

    const idle = sessionOf(await signIn(OWNER.email, OWNER.password).expect(201));
    await pool.query(`update admin_sessions set last_seen_at = now() - interval '13 hours'`);
    await http().get('/v1/admin/session').set(onConsole(idle)).expect(401);
    await http().get('/v1/admin/session').set(onConsole(owner)).expect(401);

    const expired = sessionOf(await signIn(OWNER.email, OWNER.password).expect(201));
    await pool.query(`update admin_sessions set expires_at = now() - interval '1 second'`);
    await http().get('/v1/admin/organizations/settings').set(onConsole(expired)).expect(401);
    // Ended sessions are removed on their next use: only the two left unused since remain.
    expect((await pool.query('select count(*)::int as n from admin_sessions')).rows[0].n).toBe(2);
  });

  it('signs in with a one-time token an operator opened, once (ADR-022 § 4)', async () => {
    // What the operator API stores (operator-api.int-spec): a person without a password, admin
    // of the default application, and the digests of their one-time tokens.
    await pool.query(
      `insert into admins (id, email, name, role, password_hash, external_id, created_at, updated_at)
       values ('adm_operated', 'cloud@example.test', 'Cloud', 'admin', null, 'cloud-user', now(), now())`,
    );
    await pool.query(
      `insert into admin_memberships (application_id, admin_id, role, created_at)
       values ('app_00000000000000000000000000', 'adm_operated', 'admin', now())`,
    );
    const open = async (token: string) => {
      await pool.query(
        `insert into admin_sign_in_tokens (token_hash, admin_id, created_at, expires_at)
         values ($1, 'adm_operated', now(), now() + interval '60 seconds')`,
        [createHash('sha256').update(token).digest('hex')],
      );
      return token;
    };
    const token = await open('a-one-time-token-of-the-operator-0123456789');
    const exchange = () =>
      http().post('/v1/admin/session/exchange').set(onConsole()).send({ token });
    const signedIn = await exchange().expect(201);
    // No role of their own: the admins column's is the default application's, kept for the
    // previous release, and means nothing for a person of another application (#387).
    expect(signedIn.body.admin).toEqual({
      id: 'adm_operated',
      email: 'cloud@example.test',
      name: 'Cloud',
    });
    const session = sessionOf(signedIn);
    const me = await http().get('/v1/admin/me').set(onConsole(session)).expect(200);
    expect(me.body.applications).toEqual([
      expect.objectContaining({ slug: 'default', role: 'admin', default: true }),
    ]);
    // Spent at once; an unknown token gets the sign-in's answer.
    expect((await exchange().expect(401)).body.code).toBe('ADMIN_CREDENTIALS_INVALID');
    await http()
      .post('/v1/admin/session/exchange')
      .set(onConsole())
      .send({ token: 'not-a-token' })
      .expect(401);
    // Expired after a minute.
    const late = await open('a-late-one-time-token-of-the-operator-012345');
    await pool.query(`update admin_sign_in_tokens set expires_at = now() - interval '1 second'`);
    await http()
      .post('/v1/admin/session/exchange')
      .set(onConsole())
      .send({ token: late })
      .expect(401);
    // Never with a password.
    await signIn('cloud@example.test', 'any password at all').expect(401);
    // An instance without an operator key has no operator API to open such a token.
    await http().post('/v1/operator/principals/cloud-user/sessions').expect(404);
    await pool.query(`delete from admins where id = 'adm_operated'`);
  });

  it("gives the console its settings before anyone signs in, on the console's host only", async () => {
    const settings = await http().get('/v1/admin/console').set(onConsole()).expect(200);
    expect(settings.body).toEqual({ platformUrl: null });
    await http().get('/v1/admin/console').set({ host: 'api.example.test' }).expect(404);
  });

  it('refuses the session routes without a session or with an unknown one', async () => {
    await http().get('/v1/admin/session').set(onConsole()).expect(401);
    await http().get('/v1/admin/organizations/settings').set(onConsole()).expect(401);
    await http()
      .get('/v1/admin/session')
      .set({ ...onConsole(), cookie: `${COOKIE}=not-a-session` })
      .expect(401);
  });

  it('limits sign-in attempts per email', async () => {
    const attempts = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop
      attempts.push((await signIn('limited@example.test', 'wrong password!!')).status);
    }
    expect(attempts.slice(0, 10).every((status) => status === 401)).toBe(true);
    expect(attempts[10]).toBe(429);
  });
});

// The admins as one of them lists them.
const admins = async (session: { cookie: string; csrfToken: string }) =>
  (await http().get('/v1/admin/admins').set(onConsole(session)).expect(200)).body.items as {
    id: string;
    email: string;
    role: string;
  }[];

describe("the instance's admins (ADR-015 § 4)", () => {
  const OPS = { email: 'ops@example.test', name: 'Ops', password: 'ops initial passphrase' };
  let owner: { cookie: string; csrfToken: string };
  const idOf = async (email: string, session = owner) =>
    (await admins(session)).find((admin) => admin.email === email)!.id;

  beforeAll(async () => {
    // A new window for the sign-in limits the previous cases used.
    await pool.query('delete from rate_limit_counters');
    owner = sessionOf(await signIn(OWNER.email, OWNER.password).expect(201));
  });

  it('lists the admins to every admin, without their password', async () => {
    const listed = await http().get('/v1/admin/admins').set(onConsole(owner)).expect(200);
    expect(listed.body.items.map((admin: { email: string }) => admin.email)).toEqual([
      'owner@example.test',
      'reader@example.test',
    ]);
    expect(listed.body.items[0]).toEqual({
      id: expect.stringMatching(/^adm_/),
      email: 'owner@example.test',
      name: 'Ada Owner',
      role: 'owner',
      createdAt: expect.any(String),
      lastSignedInAt: expect.any(String),
    });
    expect(JSON.stringify(listed.body)).not.toContain('scrypt');
  });

  it('lets owners alone add admins, with an email of their own', async () => {
    const created = await http()
      .post('/v1/admin/admins')
      .set(onConsole(owner))
      .send({ ...OPS, role: 'admin' })
      .expect(201);
    expect(created.body).toMatchObject({ email: OPS.email, role: 'admin', lastSignedInAt: null });
    const taken = await http()
      .post('/v1/admin/admins')
      .set(onConsole(owner))
      .send({ ...OPS, email: 'OPS@Example.test', role: 'read-only' })
      .expect(409);
    expect(taken.body.code).toBe('ADMIN_EMAIL_TAKEN');
    await http()
      .post('/v1/admin/admins')
      .set(onConsole(owner))
      .send({ ...OPS, email: 'short@example.test', role: 'admin', password: 'short' })
      .expect(400);

    // An admin lists them, never manages them.
    const ops = sessionOf(await signIn(OPS.email, OPS.password).expect(201));
    expect((await admins(ops)).map((admin) => admin.email)).toContain(OPS.email);
    const refused = await http()
      .post('/v1/admin/admins')
      .set(onConsole(ops))
      .send({ email: 'x@example.test', name: 'X', role: 'owner', password: OPS.password })
      .expect(403);
    expect(refused.body.code).toBe('INSUFFICIENT_SCOPE');
    await http()
      .delete(`/v1/admin/admins/${await idOf('reader@example.test')}`)
      .set(onConsole(ops))
      .expect(403);
  });

  it("applies a new role to the admin's open sessions at once", async () => {
    const ops = sessionOf(await signIn(OPS.email, OPS.password).expect(201));
    await http()
      .post('/v1/admin/early-access/profiles')
      .set(onConsole(ops))
      .send({ code: 'OPS' })
      .expect(201);
    const changed = await http()
      .patch(`/v1/admin/admins/${await idOf(OPS.email)}`)
      .set(onConsole(owner))
      .send({ role: 'read-only' })
      .expect(200);
    expect(changed.body.role).toBe('read-only');
    await http()
      .post('/v1/admin/early-access/profiles')
      .set(onConsole(ops))
      .send({ code: 'OPS_AGAIN' })
      .expect(403);
    // The session is the same; the role its person holds in the application is the new one.
    await http().get('/v1/admin/session').set(onConsole(ops)).expect(200);
    expect(
      (await http().get('/v1/admin/me').set(onConsole(ops)).expect(200)).body.applications,
    ).toEqual([expect.objectContaining({ slug: 'default', role: 'read-only' })]);
    await http()
      .patch('/v1/admin/admins/adm_unknown')
      .set(onConsole(owner))
      .send({ role: 'admin' })
      .expect(404);
  });

  it('always keeps an owner, and ends the sessions of a removed admin', async () => {
    const ownerId = await idOf('owner@example.test');
    const lastDemoted = await http()
      .patch(`/v1/admin/admins/${ownerId}`)
      .set(onConsole(owner))
      .send({ role: 'admin' })
      .expect(409);
    expect(lastDemoted.body.code).toBe('ADMIN_LAST_OWNER');
    const lastRemoved = await http()
      .delete(`/v1/admin/admins/${ownerId}`)
      .set(onConsole(owner))
      .expect(409);
    expect(lastRemoved.body.code).toBe('ADMIN_LAST_OWNER');

    // A second owner: the first may step down, then be removed by the second.
    await http()
      .patch(`/v1/admin/admins/${await idOf('reader@example.test')}`)
      .set(onConsole(owner))
      .send({ role: 'owner' })
      .expect(200);
    await http()
      .patch(`/v1/admin/admins/${ownerId}`)
      .set(onConsole(owner))
      .send({ role: 'admin' })
      .expect(200);
    await http()
      .post('/v1/admin/admins')
      .set(onConsole(owner))
      .send({ ...OPS, email: 'late@example.test', role: 'admin' })
      .expect(403);

    const reader = sessionOf(await signIn('reader@example.test', OWNER.password).expect(201));
    await http().delete(`/v1/admin/admins/${ownerId}`).set(onConsole(reader)).expect(204);
    await http().get('/v1/admin/session').set(onConsole(owner)).expect(401);
    await signIn(OWNER.email, OWNER.password).expect(401);
    expect(
      (
        await pool.query('select count(*)::int as n from admin_sessions where admin_id = $1', [
          ownerId,
        ])
      ).rows[0].n,
    ).toBe(0);
    await http()
      .delete(`/v1/admin/admins/${await idOf('reader@example.test', reader)}`)
      .set(onConsole(reader))
      .expect(409);
  });

  it('changes your own password with the current one, ending your other sessions', async () => {
    const current = sessionOf(await signIn('reader@example.test', OWNER.password).expect(201));
    const other = sessionOf(await signIn('reader@example.test', OWNER.password).expect(201));
    const wrong = await http()
      .put('/v1/admin/session/password')
      .set(onConsole(current))
      .send({ currentPassword: 'not the password', newPassword: 'a brand new passphrase' })
      .expect(403);
    expect(wrong.body.code).toBe('ADMIN_PASSWORD_INVALID');
    await http()
      .put('/v1/admin/session/password')
      .set(onConsole({ cookie: current.cookie }))
      .send({ currentPassword: OWNER.password, newPassword: 'a brand new passphrase' })
      .expect(403);
    await http()
      .put('/v1/admin/session/password')
      .set(onConsole(current))
      .send({ currentPassword: OWNER.password, newPassword: 'a brand new passphrase' })
      .expect(204);
    await http().get('/v1/admin/session').set(onConsole(current)).expect(200);
    await http().get('/v1/admin/session').set(onConsole(other)).expect(401);
    await signIn('reader@example.test', OWNER.password).expect(401);
    await signIn('reader@example.test', 'a brand new passphrase').expect(201);
  });

  it('audits every change to the admins, attributed to who made it', async () => {
    for (const event of [
      'admin.created',
      'admin.role_changed',
      'admin.removed',
      'admin.password_changed',
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const rows = await auditEvents(event);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.filter((row) => row.result === 'success')).toEqual(
        expect.arrayContaining([expect.objectContaining({ credential: 'admin_session' })]),
      );
    }
    expect(await auditEvents('admin.removed')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ result: 'failure', status: 409 }),
        expect.objectContaining({ result: 'success', status: 204 }),
      ]),
    );
  });

  it('lists and manages the admins of the application the console names (#326)', async () => {
    const other = 'app_70000000000000000000000000';
    // The instance's owner by now: earlier cases made the reader owner, with a new password.
    await pool.query('delete from rate_limit_counters');
    const session = sessionOf(
      await signIn('reader@example.test', 'a brand new passphrase').expect(201),
    );
    const ownerId = await idOf('reader@example.test', session);
    await pool.query(
      `insert into applications (id, slug, name) values ($1, 'other', 'Other') on conflict do nothing`,
      [other],
    );
    await pool.query(
      `insert into admin_memberships (application_id, admin_id, role, created_at) values ($1, $2, 'admin', now())`,
      [other, ownerId],
    );
    const inOther = async () =>
      (
        await http()
          .get('/v1/admin/admins')
          .set({ ...onConsole(session), 'x-pilo-application': other })
          .expect(200)
      ).body.items as { email: string; role: string }[];
    // Only that application's admins, with their role there.
    expect(await inOther()).toEqual([
      expect.objectContaining({ email: 'reader@example.test', role: 'admin' }),
    ]);
    // An admin there, not an owner: managing admins is refused.
    await http()
      .post('/v1/admin/admins')
      .set({ ...onConsole(session), 'x-pilo-application': other })
      .send({
        email: 'nobody@example.test',
        name: 'Nobody',
        role: 'admin',
        password: 'a long passphrase here',
      })
      .expect(403);
    // An application the person does not administer does not exist for them.
    await http()
      .get('/v1/admin/admins')
      .set({ ...onConsole(session), 'x-pilo-application': 'app_80000000000000000000000000' })
      .expect(404);
    // Their applications, both listed.
    const me = await http().get('/v1/admin/me').set(onConsole(session)).expect(200);
    expect(
      me.body.applications.map((application: { id: string }) => application.id).toSorted(),
    ).toEqual(['app_00000000000000000000000000', other]);
    await pool.query('delete from admin_memberships where application_id = $1', [other]);
  });
});
