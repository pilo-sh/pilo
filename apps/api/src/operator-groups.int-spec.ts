import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { loadApiConfig } from '@pilo/config';
import { DEFAULT_APPLICATION_ID, runMigrations } from '@pilo/database';
import { installJobsSchema } from '@pilo/jobs';
import { closePool, testDatabaseUrl } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { createApp } from './app.js';

// Groups of applications in the operator API (ADR-022 § 9), end to end, on a database of its own
// whose owner is, as in production, neither superuser nor BYPASSRLS. Two instances share that
// database: an operated one (an operator key and its console's platform), and a self-hosted one
// (neither), which serves the routes that do not exist on an operated instance.
const NAME = 'operator_groups';
const OWNER_ROLE = 'pilo_operator_groups_owner_test';
const OWNER_PASSWORD = 'operator-groups-owner';
const OPERATOR_KEY = 'operator-groups-test-key-0123456789-abcdef';
const ADMIN_SECRET = 'operator-groups-test-admin-secret-0123456789';
const CONSOLE_HOST = 'console.example.test';
const PLATFORM_URL = 'https://platform.example.test/v1';
const COOKIE = '__Host-platform-console';
const UNKNOWN_APPLICATION = 'app_90000000000000000000000000';

interface Session {
  cookie: string;
  csrfToken: string;
}

let app: INestApplication;
let withoutKey: INestApplication;
// The test container's superuser, on the server and on the database: fixtures and assertions.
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

const profile = (externalId: string) => ({
  email: `${externalId}@Example.test`,
  name: ` ${externalId} `,
});
const putGroup = (group: string, body: object = {}) =>
  http().put(`/v1/operator/groups/${group}`).set(operator).send(body);
const getGroup = (group: string) => http().get(`/v1/operator/groups/${group}`).set(operator);
const deleteGroup = (group: string) => http().delete(`/v1/operator/groups/${group}`).set(operator);
const putMember = (group: string, externalId: string, role: string) =>
  http()
    .put(`/v1/operator/groups/${group}/principals/${externalId}`)
    .set(operator)
    .send({ ...profile(externalId), role });
const removeMember = (group: string, externalId: string) =>
  http().delete(`/v1/operator/groups/${group}/principals/${externalId}`).set(operator);
const listMembers = (group: string, query = '') =>
  http().get(`/v1/operator/groups/${group}/principals${query}`).set(operator);
const createIn = (group: string, slug: string) =>
  http()
    .post('/v1/operator/applications')
    .set(operator)
    .send({ slug, name: `App ${slug}`, group: { externalId: group } });
const postApplication = (sent: object) =>
  http().post('/v1/operator/applications').set(operator).send(sent);
const createdIn = async (group: string, slug: string) =>
  (await createIn(group, slug).expect(201)).body.id as string;
const createOwned = async (slug: string, owner: string) =>
  (
    await http()
      .post('/v1/operator/applications')
      .set(operator)
      .send({ slug, name: `App ${slug}`, owner: { externalId: owner, ...profile(owner) } })
      .expect(201)
  ).body.id as string;
const move = (application: string, group: string | null) =>
  http()
    .patch(`/v1/operator/applications/${application}`)
    .set(operator)
    .send({ group: group === null ? null : { externalId: group } });
const putDirect = (application: string, externalId: string, role: string) =>
  http()
    .put(`/v1/operator/applications/${application}/principals/${externalId}`)
    .set(operator)
    .send({ ...profile(externalId), role });
const removeDirect = (application: string, externalId: string) =>
  http().delete(`/v1/operator/applications/${application}/principals/${externalId}`).set(operator);
const listApplications = (externalId: string) =>
  http().get(`/v1/operator/principals/${externalId}/applications`).set(operator);
const deletePrincipal = (externalId: string) =>
  http().delete(`/v1/operator/principals/${externalId}`).set(operator);
const openSession = (externalId: string) =>
  http().post(`/v1/operator/principals/${externalId}/sessions`).set(operator);
const exchange = (token: string) =>
  http().post('/v1/admin/session/exchange').set(onConsole()).send({ token });
const signIn = async (externalId: string): Promise<Session> => {
  const { token } = (await openSession(externalId).expect(201)).body;
  return sessionOf(await exchange(token).expect(201));
};
// A group with its first owner.
const groupOf = async (group: string, owner: string) => {
  await putGroup(group, { name: `Team ${group}` }).expect(200);
  await putMember(group, owner, 'owner').expect(200);
};
// What a person sees of their applications, from inside the console.
const me = async (session: Session) =>
  (
    (await http().get('/v1/admin/me').set(onConsole(session)).expect(200)).body.applications as {
      slug: string;
      role: string;
    }[]
  ).map(({ slug, role }) => [slug, role]);
// A read, and a write, of an application's admin API.
const reads = (session: Session, application: string, instance: INestApplication = app) =>
  http(instance).get('/v1/admin/admins').set(inApplication(session, application));
const writes = (session: Session, application: string) =>
  http()
    .post('/v1/admin/api-keys')
    .set(inApplication(session, application))
    .send({ name: 'Backend', scopes: ['auth.flows'] });
// Managing an application's admins: a route of the self-hosted instance only.
const addsAdmin = (session: Session, application: string, email: string) =>
  http(withoutKey).post('/v1/admin/admins').set(inApplication(session, application)).send({
    email,
    name: 'Added',
    role: 'admin',
    password: 'a correct horse battery',
  });
const directRoles = (application: string) =>
  rows(
    `select a.external_id, m.role from admin_memberships m join admins a on a.id = m.admin_id
     where m.application_id = $1 order by a.external_id`,
    [application],
  );
const groupRoles = (group: string) =>
  rows(
    `select a.external_id, m.role from application_group_memberships m
     join admins a on a.id = m.admin_id join application_groups g on g.id = m.group_id
     where g.external_id = $1 order by a.external_id`,
    [group],
  );
const audited = (group: string) =>
  rows(
    `select event, action, result, status, credential, subject, details
     from security_audit_events
     where details->>'group' = $1 or details->>'previousGroup' = $1 order by occurred_at`,
    [group],
  );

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
    AUTH_SECRET: 'operator-groups-test-auth-secret-0123456789',
    ENCRYPTION_KEY: Buffer.alloc(32, 3).toString('base64'),
    CONSOLE_HOST,
    LOG_LEVEL: 'fatal',
  };
  app = await createApp(
    loadApiConfig({ ...env, OPERATOR_API_KEY: OPERATOR_KEY, CONSOLE_PLATFORM_URL: PLATFORM_URL }),
    loadAdminTrustPolicy(),
  );
  withoutKey = await createApp(loadApiConfig(env), loadAdminTrustPolicy());
  await Promise.all([app.init(), withoutKey.init()]);
});

afterAll(async () => {
  // The applications' own pools and job queues listen for a connection lost while closing; the
  // test's pool has no such listener, and is closed for good before its database is dropped.
  await Promise.all([app?.close(), withoutKey?.close()]);
  if (database) {
    await closePool(database);
  }
  await server.query(`drop database if exists ${NAME} with (force)`);
  await server.query(`drop role if exists ${OWNER_ROLE}`);
  await server.end();
});

describe('operator API: groups of applications (ADR-022 § 9, #442)', () => {
  it('creates a group, renames it and reads it; a group exists only once named', async () => {
    const unknown = await getGroup('team-life').expect(404);
    expect(unknown.body.code).toBe('GROUP_NOT_FOUND');
    const created = await putGroup('team-life', { name: '  Life  ' }).expect(200);
    expect(created.body).toEqual({
      externalId: 'team-life',
      name: 'Life',
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/),
      updatedAt: created.body.createdAt,
    });
    // Saying it again changes nothing, not even its date.
    expect((await putGroup('team-life', { name: 'Life' }).expect(200)).body).toEqual(created.body);
    const renamed = await putGroup('team-life', { name: 'Life 2' }).expect(200);
    expect(renamed.body).toMatchObject({ name: 'Life 2', createdAt: created.body.createdAt });
    // The group is what is given: no name given, no name.
    expect((await putGroup('team-life').expect(200)).body.name).toBeNull();
    expect((await putGroup('team-life', { name: null }).expect(200)).body.name).toBeNull();
    expect((await getGroup('team-life').expect(200)).body).toEqual({
      externalId: 'team-life',
      name: null,
      createdAt: created.body.createdAt,
      updatedAt: expect.any(String),
      applications: [],
      principalCount: 0,
      ownerCount: 0,
    });
    expect(await rows(`select count(*)::int as n from application_groups`)).toEqual([{ n: 1 }]);
  });

  it('refuses a malformed id, an invalid name and anything else in the body', async () => {
    for (const [path, body] of [
      ['/v1/operator/groups/bad%20id!', {}],
      ['/v1/operator/groups/team-life', { name: '' }],
      ['/v1/operator/groups/team-life', { name: 'x'.repeat(101) }],
      ['/v1/operator/groups/team-life', { name: 'Life', plan: 'pro' }],
      ['/v1/operator/groups/team-life', { members: [] }],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await http().put(path).set(operator).send(body);
      expect([body, response.status, response.body.code]).toEqual([body, 400, 'INVALID_REQUEST']);
    }
    expect((await getGroup('bad%20id!').expect(400)).body.code).toBe('INVALID_REQUEST');
    expect((await deleteGroup('bad%20id!').expect(400)).body.code).toBe('INVALID_REQUEST');
  });

  it('deletes a group that holds no application only, with the roles held in it', async () => {
    await groupOf('team-gone', 'gone-owner');
    await putMember('team-gone', 'gone-elsewhere', 'admin').expect(200);
    const kept = await createOwned('gone-kept', 'gone-elsewhere');
    const application = await createdIn('team-gone', 'gone-app');
    const session = await signIn('gone-owner');
    const refused = await deleteGroup('team-gone').expect(409);
    expect(refused.body.code).toBe('GROUP_NOT_EMPTY');
    expect((await getGroup('team-gone').expect(200)).body.principalCount).toBe(2);

    await http().delete(`/v1/operator/applications/${application}`).set(operator).expect(204);
    // The group, its people and their sessions outlive its application.
    expect((await getGroup('team-gone').expect(200)).body).toMatchObject({
      applications: [],
      principalCount: 2,
      ownerCount: 1,
    });
    await http().get('/v1/admin/session').set(onConsole(session)).expect(200);
    await deleteGroup('team-gone').expect(204);
    expect((await getGroup('team-gone').expect(404)).body.code).toBe('GROUP_NOT_FOUND');
    expect((await deleteGroup('team-gone').expect(404)).body.code).toBe('GROUP_NOT_FOUND');
    // Somebody who administered nothing else is gone with their session; the other one stays.
    expect(
      await rows(
        `select external_id from admins where external_id in ('gone-owner', 'gone-elsewhere')`,
      ),
    ).toEqual([{ external_id: 'gone-elsewhere' }]);
    await http().get('/v1/admin/session').set(onConsole(session)).expect(401);
    expect(await directRoles(kept)).toEqual([{ external_id: 'gone-elsewhere', role: 'owner' }]);
  });

  it('gives a role once for every application of the group, those created or moved in afterwards too', async () => {
    await groupOf('team-reach', 'reach-owner');
    const first = await createdIn('team-reach', 'reach-first');
    const member = await putMember('team-reach', 'reach-dev', 'admin').expect(200);
    expect(member.body).toEqual({ adminId: expect.stringMatching(/^adm_/), role: 'admin' });
    expect(
      await rows(`select email, name, password_hash from admins where id = $1`, [
        member.body.adminId,
      ]),
    ).toEqual([{ email: 'reach-dev@example.test', name: 'reach-dev', password_hash: null }]);
    const session = await signIn('reach-dev');
    expect(await me(session)).toEqual([['reach-first', 'admin']]);

    // Created afterwards, and moved in afterwards: nothing to do for the person.
    const second = await createdIn('team-reach', 'reach-second');
    const third = await createOwned('reach-third', 'reach-stranger');
    await putMember('team-reach', 'reach-stranger', 'read-only').expect(200);
    expect((await move(third, 'team-reach').expect(200)).body).toEqual({
      id: third,
      slug: 'reach-third',
      name: 'App reach-third',
      group: { externalId: 'team-reach' },
    });
    expect(await me(session)).toEqual([
      ['reach-first', 'admin'],
      ['reach-second', 'admin'],
      ['reach-third', 'admin'],
    ]);
    for (const application of [first, second, third]) {
      // oxlint-disable-next-line no-await-in-loop
      await writes(session, application).expect(201);
    }
    // Nothing is copied into the applications: the group alone holds the roles.
    expect(
      await rows(`select 1 from admin_memberships where application_id = any($1)`, [
        [first, second, third],
      ]),
    ).toEqual([]);
    expect((await listApplications('reach-dev').expect(200)).body.items).toEqual(
      ['reach-first', 'reach-second', 'reach-third'].map((slug) => ({
        id: expect.any(String),
        slug,
        name: `App ${slug}`,
        role: 'admin',
        soleOwner: false,
        createdAt: expect.any(String),
        group: { externalId: 'team-reach' },
      })),
    );
    expect((await getGroup('team-reach').expect(200)).body).toMatchObject({
      applications: [
        { id: first, slug: 'reach-first', name: 'App reach-first' },
        { id: second, slug: 'reach-second', name: 'App reach-second' },
        { id: third, slug: 'reach-third', name: 'App reach-third' },
      ],
      principalCount: 3,
      ownerCount: 1,
    });
    // Who has access to a grouped application, as its console lists them: the group's people.
    const team = await reads(session, second).expect(200);
    expect(
      (team.body.items as { email: string; role: string }[])
        .map(({ email, role }) => [email, role])
        .toSorted(),
    ).toEqual([
      ['reach-dev@example.test', 'admin'],
      ['reach-owner@example.test', 'owner'],
      ['reach-stranger@example.test', 'read-only'],
    ]);
  });

  it('creates an application in a group that exists and has an owner, never with an owner of its own', async () => {
    await putGroup('team-new').expect(200);
    const body = { slug: 'new-app', name: 'New' };
    const group = { externalId: 'team-new' };
    const owner = { externalId: 'new-owner', ...profile('new-owner') };
    expect((await postApplication({ ...body, group }).expect(409)).body.code).toBe(
      'GROUP_HAS_NO_OWNER',
    );
    await putMember('team-new', 'new-reader', 'read-only').expect(200);
    expect((await postApplication({ ...body, group }).expect(409)).body.code).toBe(
      'GROUP_HAS_NO_OWNER',
    );
    await putMember('team-new', 'new-owner', 'owner').expect(200);
    for (const sent of [
      { ...body, group, owner },
      body,
      { ...body, group: { externalId: 'bad id!' } },
      { ...body, group: { externalId: 'team-new', name: 'New' } },
      { ...body, group: 'team-new' },
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const refused = await postApplication(sent);
      expect([sent, refused.status, refused.body.code]).toEqual([sent, 400, 'INVALID_REQUEST']);
    }
    const unknown = await postApplication({
      ...body,
      group: { externalId: 'team-nowhere' },
    }).expect(404);
    expect(unknown.body.code).toBe('GROUP_NOT_FOUND');
    expect(await rows(`select id from applications where slug = 'new-app'`)).toEqual([]);

    const created = await postApplication({ ...body, group }).expect(201);
    expect(created.body).toEqual({
      id: expect.stringMatching(/^app_/),
      slug: 'new-app',
      name: 'New',
    });
    expect((await postApplication({ ...body, group }).expect(409)).body.code).toBe(
      'APPLICATION_SLUG_TAKEN',
    );
    // Its own copy of the built-in roles, like any application.
    expect(
      await rows(`select count(*)::int as n from roles where application_id = $1`, [
        created.body.id,
      ]),
    ).toEqual(
      await rows(`select count(*)::int as n from roles where application_id = $1`, [
        DEFAULT_APPLICATION_ID,
      ]),
    );
    expect(await me(await signIn('new-owner'))).toEqual([['new-app', 'owner']]);
    expect(await me(await signIn('new-reader'))).toEqual([['new-app', 'read-only']]);
  });

  it("reserves the console's words `workspaces` and `invitations` as slugs (#362)", async () => {
    await groupOf('team-slug', 'slug-owner');
    for (const slug of ['workspaces', 'invitations']) {
      /* oxlint-disable no-await-in-loop */
      const grouped = await createIn('team-slug', slug).expect(422);
      expect(grouped.body.code).toBe('APPLICATION_SLUG_RESERVED');
      const owned = await http()
        .post('/v1/operator/applications')
        .set(operator)
        .send({
          slug,
          name: 'Reserved',
          owner: { externalId: 'slug-owner', ...profile('slug-owner') },
        })
        .expect(422);
      expect(owned.body.code).toBe('APPLICATION_SLUG_RESERVED');
      /* oxlint-enable no-await-in-loop */
    }
    expect(
      await rows(`select slug from applications where slug in ('workspaces', 'invitations')`),
    ).toEqual([]);
  });
});

describe('a role in a group is read at each request (ADR-022 § 9)', () => {
  it('applies a role change to a session already open, and each role its own abilities', async () => {
    await groupOf('team-role', 'role-owner');
    const application = await createdIn('team-role', 'role-app');
    await putMember('team-role', 'role-dev', 'owner').expect(200);
    const session = await signIn('role-dev');

    // Owner: reads, writes, and may manage admins, which a grouped application refuses to all.
    await reads(session, application).expect(200);
    await writes(session, application).expect(201);
    const asOwner = await addsAdmin(session, application, 'role-added@example.test').expect(409);
    expect(asOwner.body.code).toBe('APPLICATION_GROUPED');

    // Admin, at the next request of the same session: everything but managing admins.
    await putMember('team-role', 'role-dev', 'admin').expect(200);
    expect(await me(session)).toEqual([['role-app', 'admin']]);
    await writes(session, application).expect(201);
    const asAdmin = await addsAdmin(session, application, 'role-added@example.test').expect(403);
    expect(asAdmin.body.code).toBe('INSUFFICIENT_SCOPE');

    // Read-only: reads and changes nothing.
    await putMember('team-role', 'role-dev', 'read-only').expect(200);
    expect(await me(session)).toEqual([['role-app', 'read-only']]);
    await reads(session, application).expect(200);
    expect((await writes(session, application).expect(403)).body.code).toBe('INSUFFICIENT_SCOPE');
    expect(
      (await addsAdmin(session, application, 'role-added@example.test').expect(403)).body.code,
    ).toBe('INSUFFICIENT_SCOPE');

    // And back, without a new sign-in.
    await putMember('team-role', 'role-dev', 'admin').expect(200);
    await writes(session, application).expect(201);
    expect(await rows(`select 1 from admins where email = 'role-added@example.test'`)).toEqual([]);
  });

  it('lets no owner of a grouped application change who has access to it, on any instance', async () => {
    await groupOf('team-back', 'back-owner');
    const application = await createdIn('team-back', 'back-app');
    await putMember('team-back', 'back-mate', 'admin').expect(200);
    const owner = await signIn('back-owner');
    const [{ id: mate }] = await rows(`select id from admins where external_id = 'back-mate'`);
    const before = await groupRoles('team-back');

    // On the operated instance managing admins does not exist at all (ADR-022 § 8).
    for (const send of [
      () => http().post('/v1/admin/admins').set(inApplication(owner, application)).send({}),
      () =>
        http().patch(`/v1/admin/admins/${mate}`).set(inApplication(owner, application)).send({}),
      () => http().delete(`/v1/admin/admins/${mate}`).set(inApplication(owner, application)),
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await send();
      expect([response.status, response.body.code]).toEqual([404, 'NOT_ON_OPERATED_INSTANCE']);
    }
    // Where it exists (the same database served without an operator key), a grouped application
    // refuses it: its roles are its group's alone.
    const onSelfHosted = inApplication(owner, application);
    const added = await addsAdmin(owner, application, 'back-added@example.test').expect(409);
    const changed = await http(withoutKey)
      .patch(`/v1/admin/admins/${mate}`)
      .set(onSelfHosted)
      .send({ role: 'owner' })
      .expect(409);
    const removed = await http(withoutKey)
      .delete(`/v1/admin/admins/${mate}`)
      .set(onSelfHosted)
      .expect(409);
    expect([added, changed, removed].map((response) => response.body.code)).toEqual([
      'APPLICATION_GROUPED',
      'APPLICATION_GROUPED',
      'APPLICATION_GROUPED',
    ]);
    expect(await groupRoles('team-back')).toEqual(before);
    expect(await directRoles(application)).toEqual([]);
    expect(await rows(`select 1 from admins where email = 'back-added@example.test'`)).toEqual([]);
  });

  it('ends every access of a removed person at once: applications, sessions and one-time tokens', async () => {
    await groupOf('team-out', 'out-owner');
    const first = await createdIn('team-out', 'out-first');
    const second = await createdIn('team-out', 'out-second');
    await putMember('team-out', 'out-dev', 'admin').expect(200);
    const session = await signIn('out-dev');
    // A token opened before the removal, not spent yet.
    const pending = (await openSession('out-dev').expect(201)).body.token as string;
    await writes(session, first).expect(201);
    await writes(session, second).expect(201);

    await removeMember('team-out', 'out-dev').expect(204);
    for (const application of [first, second]) {
      /* oxlint-disable no-await-in-loop */
      expect((await reads(session, application).expect(401)).body.code).toBe('UNAUTHENTICATED');
      expect((await writes(session, application).expect(401)).body.code).toBe('UNAUTHENTICATED');
      /* oxlint-enable no-await-in-loop */
    }
    await http().get('/v1/admin/me').set(onConsole(session)).expect(401);
    expect((await exchange(pending).expect(401)).body.code).toBe('ADMIN_CREDENTIALS_INVALID');
    // They administer nothing any more: the instance does not know them, and opens them nothing.
    expect(await rows(`select 1 from admins where external_id = 'out-dev'`)).toEqual([]);
    expect((await openSession('out-dev').expect(404)).body.code).toBe('PRINCIPAL_NOT_FOUND');
    expect((await listApplications('out-dev').expect(200)).body.items).toEqual([]);
    // Removing them again, or somebody unknown, or from an unknown group.
    expect((await removeMember('team-out', 'out-dev').expect(404)).body.code).toBe(
      'PRINCIPAL_NOT_FOUND',
    );
    expect((await removeMember('team-nowhere', 'out-owner').expect(404)).body.code).toBe(
      'GROUP_NOT_FOUND',
    );
    expect(await groupRoles('team-out')).toEqual([{ external_id: 'out-owner', role: 'owner' }]);
  });

  it('ends the sessions of a removed person who still administers something else, and keeps that', async () => {
    await groupOf('team-part', 'part-owner');
    const grouped = await createdIn('team-part', 'part-grouped');
    const own = await createOwned('part-own', 'part-dev');
    await putMember('team-part', 'part-dev', 'owner').expect(200);
    const session = await signIn('part-dev');
    const pending = (await openSession('part-dev').expect(201)).body.token as string;
    expect(await me(session)).toEqual([
      ['part-grouped', 'owner'],
      ['part-own', 'owner'],
    ]);

    await removeMember('team-part', 'part-dev').expect(204);
    await reads(session, own).expect(401);
    await exchange(pending).expect(401);
    // They sign in again through the operator, and reach what is left to them only.
    const again = await signIn('part-dev');
    expect(await me(again)).toEqual([['part-own', 'owner']]);
    await writes(again, own).expect(201);
    expect((await reads(again, grouped).expect(404)).body.code).toBe('NOT_FOUND');
    expect((await writes(again, grouped).expect(404)).body.code).toBe('NOT_FOUND');
  });

  it('never opens an application of a group to a person of another one', async () => {
    await groupOf('team-a', 'a-owner');
    await groupOf('team-b', 'b-owner');
    const ofA = await createdIn('team-a', 'iso-a');
    const ofB = await createdIn('team-b', 'iso-b');
    const a = await signIn('a-owner');
    const b = await signIn('b-owner');
    expect(await me(a)).toEqual([['iso-a', 'owner']]);
    expect(await me(b)).toEqual([['iso-b', 'owner']]);
    // Exactly the answer of an application that does not exist.
    const unknown = await reads(a, UNKNOWN_APPLICATION).expect(404);
    const foreign = await reads(a, ofB).expect(404);
    expect(foreign.body).toEqual({ ...unknown.body, requestId: foreign.body.requestId });
    expect((await writes(a, ofB).expect(404)).body.code).toBe('NOT_FOUND');
    expect((await reads(b, ofA).expect(404)).body.code).toBe('NOT_FOUND');
    expect(await rows(`select 1 from api_keys where application_id = $1`, [ofB])).toEqual([]);
    expect((await listApplications('a-owner').expect(200)).body.items).toEqual([
      expect.objectContaining({ id: ofA, group: { externalId: 'team-a' } }),
    ]);
    // A role left in a grouped application itself opens nothing: the group alone is read.
    const [{ id: adminOfA }] = await rows(`select id from admins where external_id = 'a-owner'`);
    await database.query(
      `insert into admin_memberships (application_id, admin_id, role, created_at)
       values ($1, $2, 'owner', now())`,
      [ofB, adminOfA],
    );
    expect((await reads(a, ofB).expect(404)).body.code).toBe('NOT_FOUND');
    expect(await me(a)).toEqual([['iso-a', 'owner']]);
    expect((await listApplications('a-owner').expect(200)).body.items).toHaveLength(1);
    // And it never comes back when the application leaves its group.
    await move(ofB, null).expect(200);
    expect((await reads(a, ofB).expect(404)).body.code).toBe('NOT_FOUND');
    expect(await directRoles(ofB)).toEqual([{ external_id: 'b-owner', role: 'owner' }]);
  });

  it('refuses a role given, changed or removed in a grouped application itself', async () => {
    await groupOf('team-direct', 'direct-owner');
    const application = await createdIn('team-direct', 'direct-app');
    for (const send of [
      () => putDirect(application, 'direct-new', 'admin'),
      () => putDirect(application, 'direct-owner', 'read-only'),
      () => removeDirect(application, 'direct-owner'),
      () => removeDirect(application, 'direct-nobody'),
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await send();
      expect([response.status, response.body.code]).toEqual([409, 'APPLICATION_GROUPED']);
    }
    expect(await directRoles(application)).toEqual([]);
    expect(await rows(`select 1 from admins where external_id = 'direct-new'`)).toEqual([]);
    expect(await groupRoles('team-direct')).toEqual([
      { external_id: 'direct-owner', role: 'owner' },
    ]);
  });
});

describe('moving an application (ADR-022 § 9)', () => {
  it('into a group: its own roles are removed, the group alone gives access', async () => {
    const application = await createOwned('move-in', 'in-owner');
    await putDirect(application, 'in-kept', 'admin').expect(200);
    await putDirect(application, 'in-lost', 'admin').expect(200);
    await putDirect(application, 'in-elsewhere', 'read-only').expect(200);
    const elsewhere = await createOwned('move-in-other', 'in-elsewhere');
    await putGroup('team-in').expect(200);
    const kept = await signIn('in-kept');
    const lost = await signIn('in-lost');
    const other = await signIn('in-elsewhere');

    expect((await move(application, 'team-nowhere').expect(404)).body.code).toBe('GROUP_NOT_FOUND');
    expect((await move(application, 'team-in').expect(409)).body.code).toBe('GROUP_HAS_NO_OWNER');
    expect(await directRoles(application)).toHaveLength(4);
    // Whoever must keep their access is given a role in the group first.
    await putMember('team-in', 'in-owner', 'owner').expect(200);
    await putMember('team-in', 'in-kept', 'read-only').expect(200);
    expect((await move(application, 'team-in').expect(200)).body.group).toEqual({
      externalId: 'team-in',
    });
    // Again: it is where it is.
    await move(application, 'team-in').expect(200);

    expect(await directRoles(application)).toEqual([]);
    // In the group: the group's role, not the one held in the application before.
    expect(await me(kept)).toEqual([['move-in', 'read-only']]);
    expect((await writes(kept, application).expect(403)).body.code).toBe('INSUFFICIENT_SCOPE');
    // Not in the group and nothing else: gone, with their session.
    await reads(lost, application).expect(401);
    expect(await rows(`select 1 from admins where external_id = 'in-lost'`)).toEqual([]);
    // Not in the group, with another application: that one only.
    expect(await me(other)).toEqual([['move-in-other', 'owner']]);
    expect((await reads(other, application).expect(404)).body.code).toBe('NOT_FOUND');
    await reads(other, elsewhere).expect(200);
  });

  it("from a group to another: the roles are the new group's at the next request", async () => {
    await groupOf('team-from', 'from-owner');
    await groupOf('team-to', 'to-owner');
    await putGroup('team-empty').expect(200);
    const application = await createdIn('team-from', 'move-across');
    await createdIn('team-to', 'move-there');
    const from = await signIn('from-owner');
    const to = await signIn('to-owner');
    await reads(from, application).expect(200);
    expect((await reads(to, application).expect(404)).body.code).toBe('NOT_FOUND');

    expect((await move(application, 'team-empty').expect(409)).body.code).toBe(
      'GROUP_HAS_NO_OWNER',
    );
    await move(application, 'team-to').expect(200);
    expect((await reads(from, application).expect(404)).body.code).toBe('NOT_FOUND');
    await writes(to, application).expect(201);
    expect(await me(from)).toEqual([]);
    expect((await getGroup('team-from').expect(200)).body.applications).toEqual([]);
    expect(await me(to)).toEqual([
      ['move-across', 'owner'],
      ['move-there', 'owner'],
    ]);
    expect(
      (await getGroup('team-to').expect(200)).body.applications.map(
        ({ slug }: { slug: string }) => slug,
      ),
    ).toEqual(['move-across', 'move-there']);
    // The group it left holds no application: its last owner may now leave it.
    await removeMember('team-from', 'from-owner').expect(204);
  });

  it('out of any group: the owners of the group become its own owners, and nobody else', async () => {
    await groupOf('team-leave', 'leave-owner');
    await putMember('team-leave', 'leave-owner-2', 'owner').expect(200);
    await putMember('team-leave', 'leave-admin', 'admin').expect(200);
    const application = await createdIn('team-leave', 'move-out');
    const stays = await createdIn('team-leave', 'move-stays');
    const owner = await signIn('leave-owner');
    const admin = await signIn('leave-admin');

    expect((await move(application, null).expect(200)).body).toEqual({
      id: application,
      slug: 'move-out',
      name: 'App move-out',
      group: null,
    });
    await move(application, null).expect(200);
    expect(await directRoles(application)).toEqual([
      { external_id: 'leave-owner', role: 'owner' },
      { external_id: 'leave-owner-2', role: 'owner' },
    ]);
    await writes(owner, application).expect(201);
    expect((await reads(admin, application).expect(404)).body.code).toBe('NOT_FOUND');
    await reads(admin, stays).expect(200);
    expect((await listApplications('leave-owner').expect(200)).body.items).toEqual([
      expect.objectContaining({ id: application, group: null, soleOwner: false }),
      expect.objectContaining({ id: stays, group: { externalId: 'team-leave' } }),
    ]);
    // It is an application of its own again: its roles are given in it.
    await putDirect(application, 'leave-admin', 'read-only').expect(200);
    expect(await me(admin)).toEqual([
      ['move-out', 'read-only'],
      ['move-stays', 'admin'],
    ]);
    // The group no longer speaks for it.
    await putMember('team-leave', 'leave-late', 'owner').expect(200);
    expect(await me(await signIn('leave-late'))).toEqual([['move-stays', 'owner']]);
  });

  it('refuses the default application, an unknown one and a malformed request, changing nothing', async () => {
    await groupOf('team-refused', 'refused-owner');
    const grouped = await move(DEFAULT_APPLICATION_ID, 'team-refused').expect(409);
    expect(grouped.body.code).toBe('APPLICATION_IS_DEFAULT');
    // The default application is in no group: taking it out of any changes nothing.
    await move(DEFAULT_APPLICATION_ID, null).expect(200);
    expect((await move(UNKNOWN_APPLICATION, 'team-refused').expect(404)).body.code).toBe(
      'APPLICATION_NOT_FOUND',
    );
    const application = await createOwned('move-refused', 'refused-solo');
    for (const [path, body] of [
      [`/v1/operator/applications/${application}`, {}],
      [`/v1/operator/applications/${application}`, { group: 'team-refused' }],
      [`/v1/operator/applications/${application}`, { group: { externalId: 'bad id!' } }],
      [`/v1/operator/applications/${application}`, { group: null, name: 'Renamed' }],
      ['/v1/operator/applications/not-an-id', { group: null }],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await http().patch(path).set(operator).send(body);
      expect([body, response.status, response.body.code]).toEqual([body, 400, 'INVALID_REQUEST']);
    }
    expect(
      await rows(`select 1 from application_group_applications where group_id in
      (select id from application_groups where external_id = 'team-refused')`),
    ).toEqual([]);
    expect(await directRoles(application)).toEqual([
      { external_id: 'refused-solo', role: 'owner' },
    ]);
  });
});

describe('a group that holds applications keeps an owner (ADR-022 § 9)', () => {
  it('neither demotes nor removes its last owner, while it holds an application', async () => {
    await groupOf('team-sole', 'sole-owner');
    await putMember('team-sole', 'sole-admin', 'admin').expect(200);
    // Holding nothing, it may lose its owner and get it back.
    await putMember('team-sole', 'sole-owner', 'admin').expect(200);
    await putMember('team-sole', 'sole-owner', 'owner').expect(200);
    const application = await createdIn('team-sole', 'sole-app');

    for (const send of [
      () => putMember('team-sole', 'sole-owner', 'admin'),
      () => putMember('team-sole', 'sole-owner', 'read-only'),
      () => removeMember('team-sole', 'sole-owner'),
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await send();
      expect([response.status, response.body.code]).toEqual([409, 'GROUP_SOLE_OWNER']);
    }
    // Saying they are an owner again changes nothing and is no demotion.
    await putMember('team-sole', 'sole-owner', 'owner').expect(200);
    expect((await listApplications('sole-owner').expect(200)).body.items).toEqual([
      expect.objectContaining({ id: application, role: 'owner', soleOwner: true }),
    ]);
    expect((await listApplications('sole-admin').expect(200)).body.items).toEqual([
      expect.objectContaining({ id: application, role: 'admin', soleOwner: false }),
    ]);

    // The person as a whole is refused too, with the applications it would leave ownerless.
    const refused = await deletePrincipal('sole-owner').expect(409);
    expect(refused.body.code).toBe('PRINCIPAL_SOLE_OWNER');
    expect(refused.body.details).toEqual({
      applications: [{ id: application, slug: 'sole-app', name: 'App sole-app' }],
    });
    expect(await groupRoles('team-sole')).toEqual([
      { external_id: 'sole-admin', role: 'admin' },
      { external_id: 'sole-owner', role: 'owner' },
    ]);

    // With a second owner, the first one is demoted, then removed as a whole.
    await putMember('team-sole', 'sole-admin', 'owner').expect(200);
    expect((await listApplications('sole-owner').expect(200)).body.items[0].soleOwner).toBe(false);
    await putMember('team-sole', 'sole-owner', 'admin').expect(200);
    const session = await signIn('sole-owner');
    await deletePrincipal('sole-owner').expect(204);
    await reads(session, application).expect(401);
    expect(await groupRoles('team-sole')).toEqual([{ external_id: 'sole-admin', role: 'owner' }]);
    expect(await rows(`select 1 from admins where external_id = 'sole-owner'`)).toEqual([]);
    expect((await getGroup('team-sole').expect(200)).body).toMatchObject({
      principalCount: 1,
      ownerCount: 1,
    });
  });

  it('keeps an owner when two owners are demoted or removed at once', async () => {
    await groupOf('team-race', 'race-a');
    await putMember('team-race', 'race-b', 'owner').expect(200);
    await createdIn('team-race', 'race-app');
    const demoted = await Promise.all([
      putMember('team-race', 'race-a', 'admin'),
      putMember('team-race', 'race-b', 'admin'),
    ]);
    expect(demoted.map((response) => response.status).toSorted()).toEqual([200, 409]);
    expect(demoted.find((response) => response.status === 409)?.body.code).toBe('GROUP_SOLE_OWNER');
    await putMember('team-race', 'race-a', 'owner').expect(200);
    await putMember('team-race', 'race-b', 'owner').expect(200);
    const removed = await Promise.all([
      removeMember('team-race', 'race-a'),
      removeMember('team-race', 'race-b'),
    ]);
    expect(removed.map((response) => response.status).toSorted()).toEqual([204, 409]);
    expect(
      (await groupRoles('team-race')).filter(({ role }: { role: string }) => role === 'owner'),
    ).toHaveLength(1);
  });

  it('keeps an owner when the last owner leaves while an application comes in', async () => {
    await groupOf('team-enter', 'enter-owner');
    const application = await createOwned('enter-app', 'enter-solo');
    const [left, entered] = await Promise.all([
      removeMember('team-enter', 'enter-owner'),
      move(application, 'team-enter'),
    ]);
    // Either the owner left an empty group and the application stayed out, or it came in first
    // and the owner stayed: never an application in a group without an owner.
    expect([
      [204, 409],
      [409, 200],
    ]).toContainEqual([left.status, entered.status]);
    const { body } = await getGroup('team-enter').expect(200);
    expect(body.applications.length === 0 || body.ownerCount > 0).toBe(true);
    expect(body.applications.length + (await directRoles(application)).length).toBe(1);
  });
});

describe('the people of a group and the audit of its operations (ADR-022 § 9)', () => {
  it('lists the people of a group a page at a time, and refuses a foreign cursor', async () => {
    await putGroup('team-page').expect(200);
    for (const [externalId, role] of [
      ['page-c', 'read-only'],
      ['page-a', 'owner'],
      ['page-b', 'admin'],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop
      await putMember('team-page', externalId, role).expect(200);
    }
    const first = await listMembers('team-page', '?limit=2').expect(200);
    expect(first.body).toEqual({
      items: [
        { externalId: 'page-a', email: 'page-a@example.test', name: 'page-a', role: 'owner' },
        { externalId: 'page-b', email: 'page-b@example.test', name: 'page-b', role: 'admin' },
      ],
      pageInfo: { nextCursor: expect.any(String) },
    });
    const second = await listMembers(
      'team-page',
      `?limit=2&cursor=${encodeURIComponent(first.body.pageInfo.nextCursor)}`,
    ).expect(200);
    expect(second.body).toEqual({
      items: [
        { externalId: 'page-c', email: 'page-c@example.test', name: 'page-c', role: 'read-only' },
      ],
      pageInfo: { nextCursor: null },
    });
    expect((await listMembers('team-page').expect(200)).body.items).toHaveLength(3);
    // Not a cursor, and the cursor of a list ordered otherwise.
    const foreign = Buffer.from(JSON.stringify({ k: ['a', 'b'] })).toString('base64url');
    for (const cursor of ['not-a-cursor', foreign]) {
      // oxlint-disable-next-line no-await-in-loop
      const refused = await listMembers('team-page', `?cursor=${cursor}`).expect(400);
      expect(refused.body.code).toBe('INVALID_REQUEST');
    }
    expect((await listMembers('team-page', '?limit=0').expect(400)).body.code).toBe(
      'INVALID_REQUEST',
    );
    expect((await listMembers('team-nowhere').expect(404)).body.code).toBe('GROUP_NOT_FOUND');
    // An unknown group creates nobody and no group.
    expect((await putMember('team-nowhere', 'page-ghost', 'owner').expect(404)).body.code).toBe(
      'GROUP_NOT_FOUND',
    );
    expect(await rows(`select 1 from admins where external_id = 'page-ghost'`)).toEqual([]);
    for (const body of [
      { ...profile('page-d'), role: 'developer' },
      { ...profile('page-d') },
      { name: 'page-d', role: 'admin' },
      { ...profile('page-d'), role: 'admin', plan: 'pro' },
    ]) {
      /* oxlint-disable no-await-in-loop */
      const refused = await http()
        .put('/v1/operator/groups/team-page/principals/page-d')
        .set(operator)
        .send(body);
      expect([body, refused.status, refused.body.code]).toEqual([body, 400, 'INVALID_REQUEST']);
      /* oxlint-enable no-await-in-loop */
    }
    expect(await rows(`select 1 from admins where external_id = 'page-d'`)).toEqual([]);
  });

  it('records every operation under the operator credential, never with a name or an email', async () => {
    await putGroup('team-audit', { name: 'Secret name' }).expect(200);
    await putMember('team-audit', 'audit-owner', 'owner').expect(200);
    await putMember('team-audit', 'audit-mate', 'admin').expect(200);
    const application = await createdIn('team-audit', 'audit-app');
    await putMember('team-audit', 'audit-owner', 'admin').expect(409);
    await getGroup('team-audit').expect(200);
    await listMembers('team-audit').expect(200);
    await signIn('audit-mate');
    await removeMember('team-audit', 'audit-mate').expect(204);
    await deleteGroup('team-audit').expect(409);
    await move(application, null).expect(200);
    await deleteGroup('team-audit').expect(204);
    const [{ id: owner }] = await rows(`select id from admins where external_id = 'audit-owner'`);

    const entry = { credential: 'operator', subject: null };
    const group = '/v1/operator/groups/:groupExternalId';
    const entries = await audited('team-audit');
    expect(entries).toEqual([
      {
        ...entry,
        event: 'operator.group_set',
        action: `PUT ${group}`,
        result: 'success',
        status: 200,
        details: { group: 'team-audit', named: true },
      },
      {
        ...entry,
        event: 'operator.group_principal_role_set',
        action: `PUT ${group}/principals/:externalId`,
        result: 'success',
        status: 200,
        details: { group: 'team-audit', externalId: 'audit-owner', role: 'owner', adminId: owner },
      },
      {
        ...entry,
        event: 'operator.group_principal_role_set',
        action: `PUT ${group}/principals/:externalId`,
        result: 'success',
        status: 200,
        details: {
          group: 'team-audit',
          externalId: 'audit-mate',
          role: 'admin',
          adminId: expect.stringMatching(/^adm_/),
        },
      },
      {
        ...entry,
        event: 'operator.application_created',
        action: 'POST /v1/operator/applications',
        result: 'success',
        status: 201,
        details: { slug: 'audit-app', group: 'team-audit', applicationId: application },
      },
      {
        ...entry,
        event: 'operator.group_principal_role_set',
        action: `PUT ${group}/principals/:externalId`,
        result: 'failure',
        status: 409,
        details: { group: 'team-audit', externalId: 'audit-owner', role: 'admin' },
      },
      {
        ...entry,
        event: 'operator.operation',
        action: `GET ${group}`,
        result: 'success',
        status: 200,
        details: { group: 'team-audit' },
      },
      {
        ...entry,
        event: 'operator.operation',
        action: `GET ${group}/principals`,
        result: 'success',
        status: 200,
        details: { group: 'team-audit' },
      },
      {
        ...entry,
        event: 'operator.group_principal_removed',
        action: `DELETE ${group}/principals/:externalId`,
        result: 'success',
        status: 204,
        details: {
          group: 'team-audit',
          externalId: 'audit-mate',
          adminId: expect.stringMatching(/^adm_/),
          sessionsRemoved: 1,
          signInTokensRemoved: 0,
        },
      },
      {
        ...entry,
        event: 'operator.group_deleted',
        action: `DELETE ${group}`,
        result: 'failure',
        status: 409,
        details: { group: 'team-audit' },
      },
      {
        ...entry,
        event: 'operator.application_moved',
        action: 'PATCH /v1/operator/applications/:applicationId',
        result: 'success',
        status: 200,
        details: {
          applicationId: application,
          group: null,
          slug: 'audit-app',
          previousGroup: 'team-audit',
          rolesRemoved: 0,
          principalsRemoved: 0,
          ownersKept: 1,
        },
      },
      {
        ...entry,
        event: 'operator.group_deleted',
        action: `DELETE ${group}`,
        result: 'success',
        status: 204,
        details: { group: 'team-audit', rolesRemoved: 1, principalsRemoved: 0 },
      },
    ]);
    const stored = JSON.stringify(entries);
    expect(stored).not.toContain('Secret name');
    expect(stored).not.toContain('@example.test');
    expect(stored).not.toContain(OPERATOR_KEY);
  });
});

describe('groups of applications exist for an operator only (ADR-022 § 5, ADR-013)', () => {
  const routes: { method: 'get' | 'put' | 'patch' | 'delete'; path: string; body?: object }[] = [
    { method: 'put', path: '/v1/operator/groups/team-closed', body: { name: 'Closed' } },
    { method: 'get', path: '/v1/operator/groups/team-closed' },
    { method: 'delete', path: '/v1/operator/groups/team-closed' },
    { method: 'get', path: '/v1/operator/groups/team-closed/principals' },
    {
      method: 'put',
      path: '/v1/operator/groups/team-closed/principals/closed-person',
      body: { ...profile('closed-person'), role: 'owner' },
    },
    { method: 'delete', path: '/v1/operator/groups/team-closed/principals/closed-person' },
    {
      method: 'patch',
      path: `/v1/operator/applications/${UNKNOWN_APPLICATION}`,
      body: { group: null },
    },
  ];
  const send = (
    route: (typeof routes)[number],
    headers: Record<string, string | undefined>,
    instance: INestApplication = app,
  ) => {
    const sent = http(instance)[route.method](route.path).set(headers);
    return route.body ? sent.send(route.body) : sent;
  };

  it('does not exist on an instance without an operator key, whatever is presented', async () => {
    await groupOf('team-session', 'session-owner');
    await createdIn('team-session', 'session-app');
    const session = await signIn('session-owner');
    for (const route of routes) {
      for (const headers of [
        {},
        operator,
        { authorization: `Bearer ${ADMIN_SECRET}` },
        onConsole(session),
      ]) {
        // oxlint-disable-next-line no-await-in-loop
        const response = await send(route, headers, withoutKey);
        expect([route.path, response.status, response.body.code]).toEqual([
          route.path,
          404,
          'NOT_FOUND',
        ]);
      }
    }
  });

  it('opens to the operator key alone: no key, a wrong one, the admin secret, a console session and a runtime key are refused', async () => {
    const session = await signIn('session-owner');
    const apiKey = (
      await http()
        .post('/v1/admin/api-keys')
        .set({ host: CONSOLE_HOST, authorization: `Bearer ${ADMIN_SECRET}` })
        .send({ name: 'Runtime', scopes: ['auth.flows'] })
        .expect(201)
    ).body.secret as string;
    for (const route of routes) {
      for (const headers of [
        {},
        { authorization: 'Bearer not-the-operator-key-0123456789-abcdef' },
        { authorization: `Bearer ${ADMIN_SECRET}` },
        { authorization: `Bearer ${apiKey}` },
        onConsole(session),
      ]) {
        // oxlint-disable-next-line no-await-in-loop
        const response = await send(route, headers);
        expect([route.path, response.status, response.body.code]).toEqual([
          route.path,
          401,
          'UNAUTHENTICATED',
        ]);
      }
    }
    expect(
      await rows(`select 1 from application_groups where external_id = 'team-closed'`),
    ).toEqual([]);
    expect(await rows(`select 1 from admins where external_id = 'closed-person'`)).toEqual([]);
  });
});
