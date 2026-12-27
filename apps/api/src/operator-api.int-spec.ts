import 'reflect-metadata';
import { createHash, createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { IssueSetupToken } from '@pilo/admins';
import { loadApiConfig } from '@pilo/config';
import { DEFAULT_APPLICATION_ID, runMigrations } from '@pilo/database';
import { AesGcmSecretCipher } from '@pilo/encryption';
import { installJobsSchema } from '@pilo/jobs';
import { closePool, testDatabaseUrl } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { createApp } from './app.js';

// The operator API (ADR-022 § 5), end to end, on a database of its own whose owner is, as in
// production, neither superuser nor BYPASSRLS: row level security applies to every statement the
// API makes, so an operation that reached another application than the one it names would fail
// here. Two instances share that database: an operated one (an operator key and its console's
// platform), and a self-hosted one (neither).
const NAME = 'operator_api';
const OWNER_ROLE = 'pilo_operator_api_owner_test';
const OWNER_PASSWORD = 'operator-api-owner';
const OPERATOR_KEY = 'operator-api-test-key-0123456789-abcdef';
const ADMIN_SECRET = 'operator-api-test-admin-secret-0123456789';
const CONSOLE_HOST = 'console.example.test';
const PLATFORM_URL = 'https://platform.example.test/v1';
const COOKIE = '__Host-platform-console';
const CONSOLE_OWNER = {
  email: 'owner@example.test',
  name: 'Console Owner',
  password: 'correct horse battery',
};
const UNKNOWN_APPLICATION = 'app_90000000000000000000000000';

// The operator API's routes, each with a body it would accept.
const ROUTES: {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  path: string;
  body?: object;
}[] = [
  {
    method: 'post',
    path: '/v1/operator/applications',
    body: {
      slug: 'never-created',
      name: 'Never',
      owner: { externalId: 'never', email: 'never@example.test', name: 'Never' },
    },
  },
  { method: 'get', path: '/v1/operator/principals/never/applications' },
  {
    method: 'put',
    path: `/v1/operator/applications/${DEFAULT_APPLICATION_ID}/principals/never`,
    body: { email: 'never@example.test', name: 'Never', role: 'owner' },
  },
  {
    method: 'delete',
    path: `/v1/operator/applications/${DEFAULT_APPLICATION_ID}/principals/never`,
  },
  { method: 'post', path: '/v1/operator/principals/never/sessions' },
  { method: 'patch', path: '/v1/operator/principals/never', body: { name: 'Never' } },
  { method: 'delete', path: '/v1/operator/principals/never' },
  { method: 'delete', path: `/v1/operator/applications/${UNKNOWN_APPLICATION}` },
];

// The routes about the instance as a whole (ADR-022 § 8), each with a body it would accept on a
// self-hosted instance. None exists on an operated one.
const NEW_PASSWORD = 'another correct horse battery';
const INSTANCE_LEVEL_ROUTES: (typeof ROUTES)[number][] = [
  { method: 'get', path: '/v1/admin/setup' },
  {
    method: 'post',
    path: '/v1/admin/setup',
    body: { token: 'any-token', email: 'late@example.test', name: 'Late', password: NEW_PASSWORD },
  },
  {
    method: 'post',
    path: '/v1/admin/session',
    body: { email: 'owner@example.test', password: 'correct horse battery' },
  },
  {
    method: 'put',
    path: '/v1/admin/session/password',
    body: { currentPassword: 'correct horse battery', newPassword: NEW_PASSWORD },
  },
  {
    method: 'post',
    path: '/v1/admin/admins',
    body: { email: 'added@example.test', name: 'Added', role: 'admin', password: NEW_PASSWORD },
  },
  {
    method: 'patch',
    path: '/v1/admin/admins/adm_00000000000000000000000000',
    body: { role: 'admin' },
  },
  { method: 'delete', path: '/v1/admin/admins/adm_00000000000000000000000000' },
  { method: 'put', path: '/v1/admin/webhooks/settings', body: { allowPrivateAddresses: true } },
];

let app: INestApplication;
let withoutKey: INestApplication;
// The test container's superuser, on the server and on the database: fixtures and assertions.
const server = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
let database: Pool;

const bearer = (credential: string) => ({ authorization: `Bearer ${credential}` });
const operator = bearer(OPERATOR_KEY);
const http = (instance: INestApplication = app) => request(instance.getHttpServer());
const send = (
  route: (typeof ROUTES)[number],
  headers: Record<string, string>,
  instance: INestApplication = app,
) => {
  const sent = http(instance)[route.method](route.path).set(headers);
  return route.body ? sent.send(route.body) : sent;
};
const onConsole = (session?: { cookie: string; csrfToken: string }) => ({
  host: CONSOLE_HOST,
  ...(session ? { cookie: `${COOKIE}=${session.cookie}`, 'x-csrf-token': session.csrfToken } : {}),
});
const sessionOf = (response: request.Response) => ({
  cookie: ([] as string[])
    .concat(response.headers['set-cookie'] ?? [])
    .find((value) => value.startsWith(`${COOKIE}=`))!
    .split(';')[0]!
    .slice(COOKIE.length + 1),
  csrfToken: response.body.csrfToken as string,
});

const person = (externalId: string) => ({
  externalId,
  email: `${externalId}@Example.test`,
  name: ` ${externalId} `,
});
const createApplication = (slug: string, owner = `${slug}-owner`) =>
  http()
    .post('/v1/operator/applications')
    .set(operator)
    .send({ slug, name: `App ${slug}`, owner: person(owner) });
const created = async (slug: string, owner?: string) =>
  (await createApplication(slug, owner).expect(201)).body.id as string;
const putPrincipal = (application: string, externalId: string, role: string) =>
  http()
    .put(`/v1/operator/applications/${application}/principals/${encodeURIComponent(externalId)}`)
    .set(operator)
    .send({ email: `${externalId}@Example.test`, name: ` ${externalId} `, role });
const removePrincipal = (application: string, externalId: string) =>
  http().delete(`/v1/operator/applications/${application}/principals/${externalId}`).set(operator);
const openSession = (externalId: string) =>
  http().post(`/v1/operator/principals/${externalId}/sessions`).set(operator);
const listApplications = (externalId: string) =>
  http().get(`/v1/operator/principals/${externalId}/applications`).set(operator);

const rows = async (text: string, values: unknown[] = []) =>
  (await database.query(text, values)).rows;
const memberships = (externalId: string) =>
  rows(
    `select m.application_id, m.role from admin_memberships m join admins a on a.id = m.admin_id
     where a.external_id = $1 order by m.application_id`,
    [externalId],
  );
// An application's roles, as stored.
const roles = (application: string) =>
  rows(
    `select id, key, name, scope, permissions from roles where application_id = $1 order by id`,
    [application],
  );
const audited = (applicationId: string) =>
  rows(
    `select event, action, resource, result, status, credential, subject, required_scope, details
     from security_audit_events
     where details->>'applicationId' = $1 order by occurred_at`,
    [applicationId],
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
    AUTH_SECRET: 'operator-api-test-auth-secret-0123456789',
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

// Runs first, while the database holds no admin.
describe('an operated instance has no first run (ADR-022 § 8, #385)', () => {
  it('has no setup route and accepts no token, while the same database would', async () => {
    const refused = await http().get('/v1/admin/setup').set(onConsole()).expect(404);
    expect(refused.body.code).toBe('NOT_ON_OPERATED_INSTANCE');
    await http(withoutKey).get('/v1/admin/setup').set(onConsole()).expect(200, { required: true });
    // A token that is valid for this database opens nothing on the operated instance.
    const token = (await withoutKey.get(IssueSetupToken).execute())!.token;
    const setup = await http()
      .post('/v1/admin/setup')
      .set(onConsole())
      .send({ ...CONSOLE_OWNER, token })
      .expect(404);
    expect(setup.body.code).toBe('NOT_ON_OPERATED_INSTANCE');
    const admins = await database.query('select count(*)::int as n from admins');
    expect(admins.rows[0].n).toBe(0);
  });

  it('tells its console the platform that signs developers in, and the other none', async () => {
    await http().get('/v1/admin/console').set(onConsole()).expect(200, {
      platformUrl: PLATFORM_URL,
    });
    await http(withoutKey).get('/v1/admin/console').set(onConsole()).expect(200, {
      platformUrl: null,
    });
  });
});

describe('operator API: its own audience (ADR-022 § 5, ADR-013)', () => {
  let session: { cookie: string; csrfToken: string };
  let apiKey: string;

  // An admin of the instance signed in to the console, and a runtime API key.
  beforeAll(async () => {
    // Created through the instance without an operator key, on the same database: an operated
    // instance has no first run (#385).
    const token = (await withoutKey.get(IssueSetupToken).execute())!.token;
    session = sessionOf(
      await http(withoutKey)
        .post('/v1/admin/setup')
        .set(onConsole())
        .send({ ...CONSOLE_OWNER, token })
        .expect(201),
    );
    apiKey = (
      await http()
        .post('/v1/admin/api-keys')
        .set({ host: CONSOLE_HOST, ...bearer(ADMIN_SECRET) })
        .send({ name: 'Runtime', scopes: ['auth.flows'] })
        .expect(201)
    ).body.secret;
  });

  it('does not exist on an instance without an operator key, like an unknown path', async () => {
    const unknown = await http(withoutKey).get('/v1/operator/nothing-here').expect(404);
    expect(unknown.body.code).toBe('NOT_FOUND');
    for (const route of ROUTES) {
      for (const headers of [
        {},
        operator,
        bearer(ADMIN_SECRET),
        bearer(apiKey),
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
    // Nothing was done, and the instance with a key knows nobody of it.
    expect(await rows(`select id from applications where slug = 'never-created'`)).toEqual([]);
    expect(await rows(`select id from admins where external_id = 'never'`)).toEqual([]);
  });

  it('refuses a missing or wrong key', async () => {
    for (const route of ROUTES) {
      const refused: Record<string, string>[] = [
        {},
        bearer('not-the-operator-key-0123456789-abcdef'),
        bearer(`${OPERATOR_KEY}x`),
        bearer(OPERATOR_KEY.slice(0, -1)),
        { authorization: `Basic ${OPERATOR_KEY}` },
        { authorization: OPERATOR_KEY },
        { 'x-api-key': OPERATOR_KEY },
      ];
      for (const headers of refused) {
        // oxlint-disable-next-line no-await-in-loop
        const response = await send(route, headers);
        expect([route.path, response.status, response.body.code]).toEqual([
          route.path,
          401,
          'UNAUTHENTICATED',
        ]);
      }
    }
  });

  it('opens to no admin session, admin secret or runtime API key', async () => {
    // Each of them is valid where it belongs.
    await http().get('/v1/admin/session').set(onConsole(session)).expect(200);
    await http()
      .get('/v1/admin/admins')
      .set({ host: CONSOLE_HOST, ...bearer(ADMIN_SECRET) })
      .expect(200);
    await http().get('/v1/auth/oauth/providers').set(bearer(apiKey)).expect(200);
    for (const route of ROUTES) {
      for (const headers of [
        onConsole(session),
        { ...onConsole(session), authorization: 'Bearer ' },
        bearer(session.cookie),
        bearer(ADMIN_SECRET),
        bearer(apiKey),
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
    expect(await rows(`select id from applications where slug = 'never-created'`)).toEqual([]);
  });

  it('opens nothing of the admin or runtime APIs to the operator key', async () => {
    for (const path of [
      '/v1/admin/admins',
      '/v1/admin/api-keys',
      '/v1/admin/session',
      '/v1/admin/me',
      '/v1/auth/oauth/providers',
      '/v1/organizations',
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await http()
        .get(path)
        .set({ host: CONSOLE_HOST, ...operator });
      expect([path, response.status, response.body.code]).toEqual([path, 401, 'UNAUTHENTICATED']);
    }
    await http()
      .post('/v1/admin/api-keys')
      .set({ host: CONSOLE_HOST, ...operator })
      .send({ name: 'Stolen', scopes: ['auth.flows'] })
      .expect(401);
  });

  it("answers on any host, the console's included", async () => {
    await listApplications('nobody-known').set({ host: 'api.example.test' }).expect(200);
    await listApplications('nobody-known').set({ host: CONSOLE_HOST }).expect(200);
  });
});

// What an instance-level route would have changed: admins, their memberships and sessions, and
// the private addresses a worker may call.
const instanceLevelState = async () =>
  (
    await rows(
      `select (select count(*)::int from admins) as admins,
              (select count(*)::int from admin_memberships) as memberships,
              (select count(*)::int from admin_sessions) as sessions,
              (select count(*)::int from webhook_settings where allow_private_addresses) as private`,
    )
  )[0];

describe('an operated instance has nothing instance-level (ADR-022 § 8, #387)', () => {
  let owner: { cookie: string; csrfToken: string };
  let developer: { cookie: string; csrfToken: string };
  let application: string;
  let apiKey: string;

  // The owner the self-hosted instance created above, signed in there: the session lives in the
  // database both instances share. A developer signed in to their application through the
  // operator, and a runtime API key.
  beforeAll(async () => {
    owner = sessionOf(
      await http(withoutKey)
        .post('/v1/admin/session')
        .set(onConsole())
        .send({ email: CONSOLE_OWNER.email, password: CONSOLE_OWNER.password })
        .expect(201),
    );
    application = await created('level', 'level-developer');
    const { token } = (await openSession('level-developer').expect(201)).body;
    developer = sessionOf(
      await http().post('/v1/admin/session/exchange').set(onConsole()).send({ token }).expect(201),
    );
    apiKey = (
      await http()
        .post('/v1/admin/api-keys')
        .set({ host: CONSOLE_HOST, ...bearer(ADMIN_SECRET) })
        .send({ name: 'Runtime of the level', scopes: ['auth.flows'] })
        .expect(201)
    ).body.secret;
  });

  const inApplication = () => ({ ...onConsole(developer), 'x-pilo-application': application });
  it('answers every instance-level route as absent, whatever is presented', async () => {
    const before = await instanceLevelState();
    for (const route of INSTANCE_LEVEL_ROUTES) {
      for (const headers of [
        onConsole(),
        // A developer, as the owner of their application.
        inApplication(),
        onConsole(developer),
        // An admin with a password, whose session is valid on this database.
        onConsole(owner),
        { host: CONSOLE_HOST, ...bearer(ADMIN_SECRET) },
        { host: CONSOLE_HOST, ...operator },
        { host: CONSOLE_HOST, ...bearer(apiKey) },
        // Off the console's host too: the route is not there to be hidden.
        operator,
      ]) {
        // oxlint-disable-next-line no-await-in-loop
        const response = await send(route, headers);
        expect([route.method, route.path, response.status, response.body.code]).toEqual([
          route.method,
          route.path,
          404,
          'NOT_ON_OPERATED_INSTANCE',
        ]);
        expect(response.headers['set-cookie']).toBeUndefined();
      }
    }
    // Nothing was created, changed, removed or signed in.
    expect(await instanceLevelState()).toEqual(before);
    expect(
      await rows(
        `select email from admins where email in ('late@example.test', 'added@example.test')`,
      ),
    ).toEqual([]);
  });

  it('serves the same routes on a self-hosted instance, on the same database', async () => {
    const onDefault = onConsole(owner);
    await http(withoutKey).get('/v1/admin/setup').set(onConsole()).expect(200, { required: false });
    // Closed by its own rule there, not absent: an owner exists.
    const setup = await send(INSTANCE_LEVEL_ROUTES[1]!, onConsole(), withoutKey).expect(409);
    expect(setup.body.code).toBe('ADMIN_SETUP_CLOSED');
    const added = await http(withoutKey)
      .post('/v1/admin/admins')
      .set(onDefault)
      .send({ email: 'added@example.test', name: 'Added', role: 'admin', password: NEW_PASSWORD })
      .expect(201);
    const signedIn = sessionOf(
      await http(withoutKey)
        .post('/v1/admin/session')
        .set(onConsole())
        .send({ email: 'added@example.test', password: NEW_PASSWORD })
        .expect(201),
    );
    await http(withoutKey)
      .put('/v1/admin/session/password')
      .set(onConsole(signedIn))
      .send({ currentPassword: NEW_PASSWORD, newPassword: `${NEW_PASSWORD} again` })
      .expect(204);
    await http(withoutKey)
      .patch(`/v1/admin/admins/${added.body.id}`)
      .set(onDefault)
      .send({ role: 'read-only' })
      .expect(200);
    await http(withoutKey).delete(`/v1/admin/admins/${added.body.id}`).set(onDefault).expect(204);
    await http(withoutKey)
      .put('/v1/admin/webhooks/settings')
      .set(onDefault)
      .send({ allowPrivateAddresses: true })
      .expect(200);
    await http(withoutKey)
      .put('/v1/admin/webhooks/settings')
      .set(onDefault)
      .send({ allowPrivateAddresses: false })
      .expect(200);
  });

  it('leaves a developer their application, within their role', async () => {
    // Who is signed in, without a role: theirs is per application.
    const session = await http().get('/v1/admin/session').set(onConsole(developer)).expect(200);
    expect(session.body.admin).toEqual({
      id: expect.stringMatching(/^adm_/),
      email: 'level-developer@example.test',
      name: 'level-developer',
    });
    const me = await http().get('/v1/admin/me').set(onConsole(developer)).expect(200);
    expect(me.body).toEqual({
      id: session.body.admin.id,
      email: 'level-developer@example.test',
      name: 'level-developer',
      applications: [
        { id: application, slug: 'level', name: 'App level', role: 'owner', default: false },
      ],
    });
    // Who has access to the application, read only here: the operator's platform decides it.
    await putPrincipal(application, 'level-reader', 'read-only').expect(200);
    const team = await http().get('/v1/admin/admins').set(inApplication()).expect(200);
    expect(
      (team.body.items as { email: string; role: string }[])
        .map(({ email, role }) => [email, role])
        .toSorted(),
    ).toEqual([
      ['level-developer@example.test', 'owner'],
      ['level-reader@example.test', 'read-only'],
    ]);
    // Their application's own settings stay theirs to read and write.
    await http().get('/v1/admin/webhooks/settings').set(inApplication()).expect(200, {
      allowPrivateAddresses: false,
      updatedAt: null,
    });
    await http().get('/v1/admin/identity/settings').set(inApplication()).expect(200);
    await http()
      .post('/v1/admin/api-keys')
      .set(inApplication())
      .send({ name: 'Backend of the level', scopes: ['auth.flows'] })
      .expect(201);
    // A reader of the application reads it and changes nothing of it.
    const { token } = (await openSession('level-reader').expect(201)).body;
    const reader = sessionOf(
      await http().post('/v1/admin/session/exchange').set(onConsole()).send({ token }).expect(201),
    );
    const asReader = { ...onConsole(reader), 'x-pilo-application': application };
    await http().get('/v1/admin/admins').set(asReader).expect(200);
    const refused = await http()
      .post('/v1/admin/api-keys')
      .set(asReader)
      .send({ name: 'Not theirs', scopes: ['auth.flows'] })
      .expect(403);
    expect(refused.body.code).toBe('INSUFFICIENT_SCOPE');
    // Signing out stays.
    await http().delete('/v1/admin/session').set(onConsole(reader)).expect(204);
    await http().get('/v1/admin/session').set(onConsole(reader)).expect(401);
  });
});

// An application's settings that name a destination the server connects to (#393).
const smtpSettings = (overrides: object) => ({
  smtpHost: '93.184.215.14',
  smtpPort: 587,
  smtpSecure: false,
  smtpUsername: null,
  fromAddress: 'hello@example.com',
  fromName: 'Example',
  defaultLocale: 'en',
  ...overrides,
});
const oidcProvider = (discoveryUrl: string) => ({
  type: 'oidc',
  displayName: 'Internal',
  clientId: 'client',
  clientSecret: 'secret',
  redirectUri: 'https://app.example.com/auth/callback',
  enabled: true,
  discoveryUrl,
});

// Negative security suite (#393): on an operated instance, applications share the operator's
// network, so no setting of an application may make the server connect to it. The only server
// these tests could reach is their own, on the loopback address, and it must see nothing.
describe('an operated instance connects to no private address for an application (#393)', () => {
  let developer: { cookie: string; csrfToken: string };
  let application: string;
  let runtimeKey: string;
  let local: Server;
  let localPort: number;
  let connections = 0;

  const inApplication = () => ({ ...onConsole(developer), 'x-pilo-application': application });
  const stored = (table: string) =>
    rows(`select * from ${table} where application_id = $1`, [application]);

  beforeAll(async () => {
    local = createServer((_request, response) => response.writeHead(200).end('{}'));
    local.on('connection', () => {
      connections += 1;
    });
    await new Promise<void>((resolve) => local.listen(0, '127.0.0.1', resolve));
    localPort = (local.address() as AddressInfo).port;
    application = await created('outbound', 'outbound-developer');
    const { token } = (await openSession('outbound-developer').expect(201)).body;
    developer = sessionOf(
      await http().post('/v1/admin/session/exchange').set(onConsole()).send({ token }).expect(201),
    );
    runtimeKey = (
      await http()
        .post('/v1/admin/api-keys')
        .set(inApplication())
        .send({ name: 'Sign-in flows', scopes: ['auth.flows'] })
        .expect(201)
    ).body.secret;
  });

  afterAll(async () => {
    local.closeAllConnections();
    await new Promise((resolve) => local.close(resolve));
  });

  it.each([
    '127.0.0.1',
    'localhost',
    '10.0.0.5',
    '169.254.169.254',
    '2130706433',
    '0x7f.1',
    'postgres',
    'db.internal',
  ])('refuses the SMTP server %s when the email settings are saved', async (smtpHost) => {
    const response = await http()
      .put('/v1/admin/email/settings')
      .set(inApplication())
      .send(smtpSettings({ smtpHost }))
      .expect(422);
    expect(response.body.code).toBe('EMAIL_DESTINATION_REFUSED');
    expect(response.body.details.fields[0].path).toBe('smtpHost');
    expect(await stored('email_settings')).toEqual([]);
  });

  it('refuses an SMTP port that is not a mail submission port', async () => {
    const response = await http()
      .put('/v1/admin/email/settings')
      .set(inApplication())
      .send(smtpSettings({ smtpPort: 5432 }))
      .expect(422);
    expect(response.body.code).toBe('EMAIL_DESTINATION_REFUSED');
    expect(response.body.details.fields[0].path).toBe('smtpPort');
    expect(await stored('email_settings')).toEqual([]);
  });

  it('refuses SMTP settings stored before the rule, when an email is sent', async () => {
    await database.query(
      `insert into email_settings (application_id, smtp_host, smtp_port, smtp_secure,
         from_address, default_locale, updated_at)
       values ($1, '127.0.0.1', $2, false, 'hello@example.com', 'en', now())`,
      [application, localPort],
    );
    const byPort = await http()
      .post('/v1/admin/email/test')
      .set(inApplication())
      .send({ to: 'me@example.com' })
      .expect(422);
    expect(byPort.body.code).toBe('EMAIL_DESTINATION_REFUSED');
    await database.query(`update email_settings set smtp_port = 587 where application_id = $1`, [
      application,
    ]);
    const byAddress = await http()
      .post('/v1/admin/email/test')
      .set(inApplication())
      .send({ to: 'me@example.com' })
      .expect(422);
    expect(byAddress.body.code).toBe('EMAIL_DESTINATION_REFUSED');
    // The answer names the rule, never an address.
    expect(JSON.stringify(byAddress.body)).not.toContain('127.0.0.1');
    expect(connections).toBe(0);
    await database.query(`delete from email_settings where application_id = $1`, [application]);
  });

  it.each([
    'https://127.0.0.1/.well-known/openid-configuration',
    'https://localhost/.well-known/openid-configuration',
    'https://169.254.169.254/latest/meta-data',
    'https://2130706433/.well-known/openid-configuration',
    'https://[::1]/.well-known/openid-configuration',
    'https://[::ffff:10.0.0.1]/.well-known/openid-configuration',
    'https://keycloak/.well-known/openid-configuration',
    'https://user:pass@93.184.215.14/.well-known/openid-configuration',
  ])('refuses the OIDC discovery document %s', async (discoveryUrl) => {
    const response = await http()
      .put('/v1/admin/identity/oauth-providers/internal')
      .set(inApplication())
      .send(oidcProvider(discoveryUrl))
      .expect(422);
    expect(response.body.code).toBe('OAUTH_PROVIDER_URL_REFUSED');
    expect(response.body.details.fields[0].path).toBe('discoveryUrl');
    expect(await stored('oauth_providers')).toEqual([]);
  });

  it('refuses a self-hosted GitLab on a private address', async () => {
    const response = await http()
      .put('/v1/admin/identity/oauth-providers/gitlab')
      .set(inApplication())
      .send({
        type: 'gitlab',
        clientId: 'client',
        clientSecret: 'secret',
        redirectUri: 'https://app.example.com/auth/callback',
        enabled: true,
        issuer: 'https://192.168.1.10',
      })
      .expect(422);
    expect(response.body.code).toBe('OAUTH_PROVIDER_URL_REFUSED');
    expect(await stored('oauth_providers')).toEqual([]);
  });

  it('fetches no discovery document from a provider stored before the rule', async () => {
    await database.query(
      `insert into oauth_providers (application_id, provider, type, display_name, client_id,
         client_secret_encrypted, redirect_uri, enabled, options, updated_at)
       values ($1, 'internal', 'oidc', 'Internal', 'client', $2,
         'https://app.example.com/auth/callback', true, $3, now())`,
      [
        application,
        new AesGcmSecretCipher(Buffer.alloc(32, 3)).encrypt('secret'),
        JSON.stringify({
          discoveryUrl: `https://127.0.0.1:${localPort}/.well-known/openid-configuration`,
          scopes: ['openid'],
        }),
      ],
    );
    const response = await http()
      .post('/v1/auth/oauth/internal/start')
      // The route requires the visitor's address (#395): without it the provider is never reached.
      .set({ ...bearer(runtimeKey), 'x-client-ip': '203.0.113.7' })
      .send({ locale: 'en' });
    // The provider cannot be used, and the server was never contacted.
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(connections).toBe(0);
    await database.query(`delete from oauth_providers where application_id = $1`, [application]);
  });

  it('refuses private webhook endpoints, whatever the stored setting says', async () => {
    await database.query(
      `insert into webhook_settings (application_id, allow_private_addresses, updated_at)
       values ($1, true, now())`,
      [application],
    );
    const settings = await http()
      .get('/v1/admin/webhooks/settings')
      .set(inApplication())
      .expect(200);
    expect(settings.body.allowPrivateAddresses).toBe(false);
    for (const url of [
      `http://127.0.0.1:${localPort}/events`,
      'https://localhost/events',
      'https://169.254.169.254/latest/meta-data',
      'https://[::ffff:127.0.0.1]/events',
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await http()
        .post('/v1/admin/webhooks/endpoints')
        .set(inApplication())
        .send({ url, eventTypes: ['purchase.completed'] })
        .expect(422);
      expect(response.body.code).toBe('WEBHOOK_URL_REFUSED');
    }
    expect(await stored('webhook_endpoints')).toEqual([]);
    expect(connections).toBe(0);
  });

  it('accepts the same destinations on a self-hosted instance, on the same database', async () => {
    const owner = sessionOf(
      await http(withoutKey)
        .post('/v1/admin/session')
        .set(onConsole())
        .send({ email: CONSOLE_OWNER.email, password: CONSOLE_OWNER.password })
        .expect(201),
    );
    const selfHosted = onConsole(owner);
    // A local relay, on any port.
    const saved = await http(withoutKey)
      .put('/v1/admin/email/settings')
      .set(selfHosted)
      .send(smtpSettings({ smtpHost: 'localhost', smtpPort: 1025 }))
      .expect(200);
    expect(saved.body).toMatchObject({ smtpHost: 'localhost', smtpPort: 1025 });
    // A local identity provider.
    await http(withoutKey)
      .put('/v1/admin/identity/oauth-providers/internal')
      .set(selfHosted)
      .send(oidcProvider('https://keycloak/realms/main/.well-known/openid-configuration'))
      .expect(200);
    await http(withoutKey)
      .delete('/v1/admin/identity/oauth-providers/internal')
      .set(selfHosted)
      .expect(204);
  });
});

describe('operator API: applications and the people who administer them', () => {
  it('creates an application with its own copy of the built-in roles, and its owner', async () => {
    const response = await createApplication('acme', 'user-0').expect(201);
    const id = response.body.id as string;
    expect(response.body).toEqual({ id, slug: 'acme', name: 'App acme' });
    expect(id).toMatch(/^app_[0-9a-hjkmnp-tv-z]{26}$/);
    expect(await roles(id)).toEqual(await roles(DEFAULT_APPLICATION_ID));
    expect(await roles(id)).toHaveLength(5);
    expect(await memberships('user-0')).toEqual([{ application_id: id, role: 'owner' }]);

    const taken = await createApplication('acme', 'user-late').expect(409);
    expect(taken.body.code).toBe('APPLICATION_SLUG_TAKEN');
    expect(await rows(`select id from admins where external_id = 'user-late'`)).toEqual([]);
    // The console's own words: its pages would be hidden behind the application.
    for (const reserved of ['settings', 'sign-in', 'products']) {
      // oxlint-disable-next-line no-await-in-loop
      const refused = await createApplication(reserved).expect(422);
      expect(refused.body.code).toBe('APPLICATION_SLUG_RESERVED');
    }
    const valid = { slug: 'valid', name: 'Valid', owner: person('user-valid') };
    for (const body of [
      { ...valid, slug: 'Not A Slug' },
      { ...valid, slug: '-valid' },
      { ...valid, slug: 'a'.repeat(64) },
      { ...valid, name: '   ' },
      { ...valid, name: 'a'.repeat(101) },
      { ...valid, owner: { ...valid.owner, externalId: 'bad id!' } },
      { ...valid, owner: { ...valid.owner, email: 'not-an-email' } },
      { ...valid, owner: { ...valid.owner, name: '' } },
      { ...valid, owner: { ...valid.owner, role: 'owner' } },
      { slug: 'valid', name: 'Valid' },
      { ...valid, id: 'app_chosen' },
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const invalid = await http().post('/v1/operator/applications').set(operator).send(body);
      expect([body, invalid.status, invalid.body.code]).toEqual([body, 400, 'INVALID_REQUEST']);
    }
    expect(await rows(`select slug from applications where slug in ('valid', 'settings')`)).toEqual(
      [],
    );
    expect(await rows(`select id from admins where external_id = 'user-valid'`)).toEqual([]);
  });

  it('creates the application and its owner together or not at all', async () => {
    // The owner's membership cannot be stored: the transaction that created the application and
    // its roles fails as a whole.
    await database.query(`
      create function refuse_membership() returns trigger language plpgsql as $$
      begin raise exception 'membership refused'; end $$;
      create trigger refuse_membership before insert on admin_memberships
        for each row execute function refuse_membership();
    `);
    try {
      const failed = await createApplication('atomic', 'user-atomic').expect(500);
      expect(failed.body.code).toBe('INTERNAL_ERROR');
      expect(JSON.stringify(failed.body)).not.toContain('membership refused');
    } finally {
      await database.query(`
        drop trigger refuse_membership on admin_memberships;
        drop function refuse_membership();
      `);
    }
    expect(await rows(`select id from applications where slug = 'atomic'`)).toEqual([]);
    expect(await rows(`select id from admins where external_id = 'user-atomic'`)).toEqual([]);
    expect(
      await rows(`select application_id from roles where application_id <> all($1)`, [
        (await rows('select id from applications')).map((row) => row.id),
      ]),
    ).toEqual([]);
    // Nothing of the failure is left in the way.
    const id = await created('atomic', 'user-atomic');
    expect(await memberships('user-atomic')).toEqual([{ application_id: id, role: 'owner' }]);
  });

  it('makes a person an admin of several applications, without a password', async () => {
    const first = await created('first', 'user-1');
    const second = await created('second');
    const [{ id }] = await rows(`select id from admins where external_id = 'user-1'`);
    const added = await putPrincipal(second, 'user-1', 'read-only').expect(200);
    expect(added.body).toEqual({ adminId: id, role: 'read-only' });
    // Not an admin of the default application: the column read before #326 stays read only.
    expect(
      await rows('select email, name, role, password_hash from admins where id = $1', [id]),
    ).toEqual([
      { email: 'user-1@example.test', name: 'user-1', role: 'read-only', password_hash: null },
    ]);
    expect(await memberships('user-1')).toEqual(
      [
        { application_id: first, role: 'owner' },
        { application_id: second, role: 'read-only' },
      ].toSorted((a, b) => a.application_id.localeCompare(b.application_id)),
    );
    // Saying it again changes nothing; saying it otherwise refreshes the display copy.
    expect((await putPrincipal(second, 'user-1', 'read-only').expect(200)).body).toEqual(
      added.body,
    );
    await http()
      .put(`/v1/operator/applications/${second}/principals/user-1`)
      .set(operator)
      .send({ email: 'Renamed@Example.test', name: 'Renamed', role: 'admin' })
      .expect(200, { adminId: id, role: 'admin' });
    expect(await rows('select email, name, role from admins where id = $1', [id])).toEqual([
      { email: 'renamed@example.test', name: 'Renamed', role: 'read-only' },
    ]);
    expect(
      await rows(`select count(*)::int as n from admins where external_id = 'user-1'`),
    ).toEqual([{ n: 1 }]);

    const unknown = await putPrincipal(UNKNOWN_APPLICATION, 'user-1', 'owner').expect(404);
    expect(unknown.body.code).toBe('APPLICATION_NOT_FOUND');
    expect(
      (await putPrincipal(UNKNOWN_APPLICATION, 'user-new', 'owner').expect(404)).body.code,
    ).toBe('APPLICATION_NOT_FOUND');
    expect(await rows(`select id from admins where external_id = 'user-new'`)).toEqual([]);
    expect((await putPrincipal(first, 'bad id!', 'owner').expect(400)).body.code).toBe(
      'INVALID_REQUEST',
    );
    expect((await putPrincipal(first, 'user-2', 'superuser').expect(400)).body.code).toBe(
      'INVALID_REQUEST',
    );
    expect(await rows(`select id from admins where external_id = 'user-2'`)).toEqual([]);
  });

  it("keeps the default application's role in the admins table, for the previous release", async () => {
    await putPrincipal(DEFAULT_APPLICATION_ID, 'user-default', 'admin').expect(200);
    const role = () => rows(`select role from admins where external_id = 'user-default'`);
    expect(await role()).toEqual([{ role: 'admin' }]);
    const other = await created('beside-default');
    await putPrincipal(other, 'user-default', 'owner').expect(200);
    expect(await role()).toEqual([{ role: 'admin' }]);
    await putPrincipal(DEFAULT_APPLICATION_ID, 'user-default', 'read-only').expect(200);
    expect(await role()).toEqual([{ role: 'read-only' }]);
    // The instance's own admin stays the default application's owner, whoever the operator adds.
    expect(
      await rows(
        `select a.email, m.role from admin_memberships m join admins a on a.id = m.admin_id
         where m.application_id = $1 and m.role = 'owner'`,
        [DEFAULT_APPLICATION_ID],
      ),
    ).toEqual([{ email: CONSOLE_OWNER.email, role: 'owner' }]);
  });

  // ADR-022 § 4: a developer who is also an admin of the instance, with the same email, stays
  // two people; the email of someone the operator manages collides with nobody's.
  it('makes a person an admin whoever else carries their email (#377)', async () => {
    const application = await created('shared-email');
    const put = (externalId: string) =>
      http()
        .put(`/v1/operator/applications/${application}/principals/${externalId}`)
        .set(operator)
        .send({ email: CONSOLE_OWNER.email, name: externalId, role: 'admin' })
        .expect(200);
    const developer = (await put('user-7')).body.adminId as string;
    const twin = (await put('user-8')).body.adminId as string;
    expect(
      await rows(
        `select id, external_id, password_hash is not null as password from admins
         where email = $1 order by external_id nulls first`,
        [CONSOLE_OWNER.email],
      ),
    ).toEqual([
      { id: expect.any(String), external_id: null, password: true },
      { id: developer, external_id: 'user-7', password: false },
      { id: twin, external_id: 'user-8', password: false },
    ]);
    // On a self-hosted instance sharing the database, the admin still signs in with that email
    // and their own password.
    await http(withoutKey)
      .post('/v1/admin/session')
      .set(onConsole())
      .send({ email: CONSOLE_OWNER.email, password: CONSOLE_OWNER.password })
      .expect(201);
  });

  it("changes and removes an admin, keeping each application's owner", async () => {
    const application = await created('team', 'lead');
    const other = await created('elsewhere', 'lead');
    await putPrincipal(application, 'mate', 'admin').expect(200);
    expect((await putPrincipal(application, 'lead', 'admin').expect(409)).body.code).toBe(
      'APPLICATION_LAST_OWNER',
    );
    expect((await removePrincipal(application, 'lead').expect(409)).body.code).toBe(
      'APPLICATION_LAST_OWNER',
    );
    expect(await memberships('lead')).toHaveLength(2);
    await putPrincipal(application, 'mate', 'owner').expect(200);
    await putPrincipal(application, 'lead', 'read-only').expect(200);
    expect(await memberships('mate')).toEqual([{ application_id: application, role: 'owner' }]);
    // Out of one application, still an admin of the other.
    await removePrincipal(application, 'lead').expect(204, '');
    expect(await memberships('lead')).toEqual([{ application_id: other, role: 'owner' }]);
    // Out of every application: the person is removed, with their sessions.
    await database.query(
      `insert into admin_sessions (id, admin_id, token_hash, created_at, last_seen_at, expires_at)
       select 'ads_mate', id, 'hash-mate', now(), now(), now() + interval '1 day' from admins where external_id = 'mate'`,
    );
    await putPrincipal(application, 'heir', 'owner').expect(200);
    await removePrincipal(application, 'mate').expect(204);
    expect(await rows(`select id from admins where external_id = 'mate'`)).toEqual([]);
    expect(await rows(`select id from admin_sessions where id = 'ads_mate'`)).toEqual([]);

    expect((await removePrincipal(application, 'mate').expect(404)).body.code).toBe(
      'PRINCIPAL_NOT_FOUND',
    );
    // Known elsewhere, no admin here.
    expect((await removePrincipal(application, 'lead').expect(404)).body.code).toBe(
      'PRINCIPAL_NOT_FOUND',
    );
    expect((await removePrincipal(UNKNOWN_APPLICATION, 'lead').expect(404)).body.code).toBe(
      'APPLICATION_NOT_FOUND',
    );
    expect((await removePrincipal(application, 'bad%20id!').expect(400)).body.code).toBe(
      'INVALID_REQUEST',
    );
    expect(await memberships('lead')).toEqual([{ application_id: other, role: 'owner' }]);
  });

  it('keeps an owner when two owners are demoted or removed at once', async () => {
    const application = await created('raced', 'racer-a');
    await putPrincipal(application, 'racer-b', 'owner').expect(200);
    const demoted = await Promise.all([
      putPrincipal(application, 'racer-a', 'admin'),
      putPrincipal(application, 'racer-b', 'admin'),
    ]);
    expect(demoted.map((response) => response.status).toSorted()).toEqual([200, 409]);
    const removed = await Promise.all([
      removePrincipal(application, 'racer-a'),
      removePrincipal(application, 'racer-b'),
    ]);
    expect(removed.map((response) => response.status).toSorted()).toEqual([204, 409]);
    expect(
      await rows(`select role from admin_memberships where application_id = $1`, [application]),
    ).toEqual([{ role: 'owner' }]);
  });

  it("lists a person's applications with their role in each, and nobody else's (#370)", async () => {
    const beta = await created('listed-beta', 'other-lister');
    const alpha = await created('listed-alpha', 'lister');
    await putPrincipal(beta, 'lister', 'read-only').expect(200);
    await created('listed-gamma', 'other-lister');
    const listed = await listApplications('lister').expect(200);
    expect(listed.body).toEqual({
      items: [
        {
          id: alpha,
          slug: 'listed-alpha',
          name: 'App listed-alpha',
          role: 'owner',
          soleOwner: true,
          createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/),
          group: null,
        },
        {
          id: beta,
          slug: 'listed-beta',
          name: 'App listed-beta',
          role: 'read-only',
          soleOwner: false,
          createdAt: expect.any(String),
          group: null,
        },
      ],
    });
    expect((await listApplications('nobody-known').expect(200)).body).toEqual({ items: [] });
    expect((await listApplications('bad%20id!').expect(400)).body.code).toBe('INVALID_REQUEST');
  });

  it('opens a one-time sign-in token for a person who administers an application', async () => {
    const application = await created('signin', 'signer');
    const opened = await openSession('signer').expect(201);
    const token = opened.body.token as string;
    expect(opened.headers['cache-control']).toBe('no-store');
    // 256 bits in base64url, stored as its SHA-256 digest only, for a minute.
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = await rows(
      `select a.external_id, t.expires_at, t.expires_at - t.created_at as lifetime
       from admin_sign_in_tokens t join admins a on a.id = t.admin_id where t.token_hash = $1`,
      [createHash('sha256').update(token).digest('hex')],
    );
    expect(stored).toEqual([
      {
        external_id: 'signer',
        expires_at: new Date(opened.body.expiresAt),
        lifetime: { minutes: 1 },
      },
    ]);
    expect(await rows(`select 1 from admin_sign_in_tokens where token_hash = $1`, [token])).toEqual(
      [],
    );
    expect((await openSession('signer').expect(201)).body.token).not.toBe(token);
    // Expired ones are forgotten when another is opened.
    await database.query(
      `update admin_sign_in_tokens set expires_at = now() - interval '1 second'`,
    );
    await openSession('signer').expect(201);
    expect(await rows(`select count(*)::int as n from admin_sign_in_tokens`)).toEqual([{ n: 1 }]);

    expect((await openSession('nobody-here').expect(404)).body.code).toBe('PRINCIPAL_NOT_FOUND');
    expect((await openSession('bad%20id!').expect(400)).body.code).toBe('INVALID_REQUEST');
    // The instance's own admin is nobody the operator manages, whatever their id or email.
    const [{ id: consoleOwner }] = await rows(`select id from admins where external_id is null`);
    for (const name of [consoleOwner as string, CONSOLE_OWNER.email]) {
      // oxlint-disable-next-line no-await-in-loop
      await openSession(encodeURIComponent(name)).expect(404);
    }
    // Out of their only application, the person is gone and so are their tokens.
    await putPrincipal(application, 'signer-heir', 'owner').expect(200);
    await removePrincipal(application, 'signer').expect(204);
    await openSession('signer').expect(404);
    expect(await rows(`select count(*)::int as n from admin_sign_in_tokens`)).toEqual([{ n: 0 }]);
  });

  it('gives a developer a working console session on their application, from end to end', async () => {
    const application = (await createApplication('flow', 'developer').expect(201)).body;
    expect((await listApplications('developer').expect(200)).body.items).toEqual([
      expect.objectContaining({ id: application.id, slug: 'flow', role: 'owner' }),
    ]);
    const { token } = (await openSession('developer').expect(201)).body;
    const exchange = () =>
      http().post('/v1/admin/session/exchange').set(onConsole()).send({ token });
    const signedIn = await exchange().expect(201);
    const session = sessionOf(signedIn);
    expect(signedIn.body.admin).toMatchObject({
      email: 'developer@example.test',
      name: 'developer',
    });

    const me = await http().get('/v1/admin/me').set(onConsole(session)).expect(200);
    expect(me.body.applications).toEqual([
      { id: application.id, slug: 'flow', name: 'App flow', role: 'owner', default: false },
    ]);
    // Their application's admin API, as its owner: its admins, and its own copy of the roles.
    const inApplication = { ...onConsole(session), 'x-pilo-application': application.id };
    const admins = await http().get('/v1/admin/admins').set(inApplication).expect(200);
    expect(admins.body.items).toEqual([
      expect.objectContaining({ email: 'developer@example.test', role: 'owner' }),
    ]);
    await http()
      .post('/v1/admin/api-keys')
      .set(inApplication)
      .send({ name: 'Backend', scopes: ['auth.flows'] })
      .expect(201);
    expect(await rows(`select application_id from api_keys where name = 'Backend'`)).toEqual([
      { application_id: application.id },
    ]);
    // No other application exists for them: the default one, or another developer's.
    await http().get('/v1/admin/admins').set(onConsole(session)).expect(404);
    const others = await created('flow-of-another');
    await http()
      .get('/v1/admin/admins')
      .set({ ...onConsole(session), 'x-pilo-application': others })
      .expect(404);
    // The session is no operator credential, and the token is spent.
    await listApplications('developer')
      .set({ authorization: '', ...onConsole(session) })
      .expect(401);
    expect((await exchange().expect(401)).body.code).toBe('ADMIN_CREDENTIALS_INVALID');
    // Never with a password: not here, where no route takes one, nor on a self-hosted instance
    // that would share the database.
    await http()
      .post('/v1/admin/session')
      .set(onConsole())
      .send({ email: 'developer@example.test', password: 'any password at all' })
      .expect(404);
    await http(withoutKey)
      .post('/v1/admin/session')
      .set(onConsole())
      .send({ email: 'developer@example.test', password: 'any password at all' })
      .expect(401);
    // Taken out of the application, their session ends with them.
    await putPrincipal(application.id, 'successor', 'owner').expect(200);
    await removePrincipal(application.id, 'developer').expect(204);
    await http().get('/v1/admin/me').set(onConsole(session)).expect(401);
  });

  it("leaves the instance's own application as it was", async () => {
    // The operator's work for other applications never shows in the default one, whose requests
    // reuse the same pooled connections.
    const listed = await http()
      .get('/v1/admin/admins')
      .set({ host: CONSOLE_HOST, ...bearer(ADMIN_SECRET) })
      .expect(200);
    expect(
      (listed.body.items as { email: string }[]).map((admin) => admin.email).toSorted(),
    ).toEqual([CONSOLE_OWNER.email, 'user-default@example.test']);
  });

  it('records every operation in the security audit log, under the operator credential', async () => {
    const application = await created('audited', 'audited-person');
    await putPrincipal(application, 'audited-mate', 'admin').expect(200);
    await putPrincipal(application, 'audited-person', 'admin').expect(409);
    await removePrincipal(application, 'audited-mate').expect(204);
    const [{ id: adminId }] = await rows(
      `select id from admins where external_id = 'audited-person'`,
    );
    const route = '/v1/operator/applications/:applicationId/principals/:externalId';
    const entry = { credential: 'operator', subject: null, required_scope: null };
    expect(await audited(application)).toEqual([
      {
        ...entry,
        event: 'operator.application_created',
        action: 'POST /v1/operator/applications',
        resource: '/v1/operator/applications',
        result: 'success',
        status: 201,
        details: {
          applicationId: application,
          slug: 'audited',
          externalId: 'audited-person',
          adminId,
          role: 'owner',
        },
      },
      {
        ...entry,
        event: 'operator.principal_role_set',
        action: `PUT ${route}`,
        resource: `/v1/operator/applications/${application}/principals/audited-mate`,
        result: 'success',
        status: 200,
        details: {
          applicationId: application,
          externalId: 'audited-mate',
          adminId: expect.stringMatching(/^adm_/),
          role: 'admin',
        },
      },
      {
        ...entry,
        event: 'operator.principal_role_set',
        action: `PUT ${route}`,
        resource: `/v1/operator/applications/${application}/principals/audited-person`,
        result: 'failure',
        status: 409,
        details: { applicationId: application, externalId: 'audited-person', role: 'admin' },
      },
      {
        ...entry,
        event: 'operator.principal_removed',
        action: `DELETE ${route}`,
        resource: `/v1/operator/applications/${application}/principals/audited-mate`,
        result: 'success',
        status: 204,
        details: {
          applicationId: application,
          externalId: 'audited-mate',
          adminId: expect.stringMatching(/^adm_/),
        },
      },
    ]);

    // A sign-in is recorded without its token, and a listing as the generic operation.
    const { token } = (await openSession('audited-person').expect(201)).body;
    await listApplications('audited-person').expect(200);
    expect(
      await rows(
        `select event, status, credential, details from security_audit_events
         where details->>'externalId' = 'audited-person' and action like '%/principals/:externalId/%'
         order by occurred_at`,
      ),
    ).toEqual([
      {
        event: 'operator.session_opened',
        status: 201,
        credential: 'operator',
        details: { externalId: 'audited-person', adminId },
      },
      {
        event: 'operator.operation',
        status: 200,
        credential: 'operator',
        details: { externalId: 'audited-person' },
      },
    ]);
    for (const secret of [token as string, OPERATOR_KEY]) {
      expect(
        // oxlint-disable-next-line no-await-in-loop
        await rows(`select id from security_audit_events e where e::text like '%' || $1 || '%'`, [
          secret,
        ]),
      ).toEqual([]);
    }
    // A request the guard refused is no operator operation.
    expect(
      await rows(
        `select id from security_audit_events where event like 'operator.%' and credential is distinct from 'operator'`,
      ),
    ).toEqual([]);
  });
});

// An application, and a key its developer creates in it.
const applicationWithKey = async (slug: string, scopes: string[]) => {
  const id = await created(slug, `${slug}-developer`);
  const { token } = (await openSession(`${slug}-developer`).expect(201)).body;
  const developer = sessionOf(
    await http().post('/v1/admin/session/exchange').set(onConsole()).send({ token }).expect(201),
  );
  const key = await http()
    .post('/v1/admin/api-keys')
    .set({ ...onConsole(developer), 'x-pilo-application': id })
    .send({ name: `Backend of ${slug}`, scopes })
    .expect(201);
  return { id, key: bearer(key.body.secret as string) };
};

// What the directory reads of a person and their organization.
const pathsOf = (member: { accountId: string; organizationId: string }) => [
  `/v1/directory/organizations/${member.organizationId}`,
  `/v1/directory/organizations/${member.organizationId}/members`,
  `/v1/directory/organizations/${member.organizationId}/invitations`,
  `/v1/directory/accounts/${member.accountId}/organizations`,
];

// Email jobs are sealed with the instance key (#88).
const cipher = new AesGcmSecretCipher(Buffer.alloc(32, 3));
const codeFor = async (email: string) => {
  const jobs = await rows(
    `select data from pgboss.job where name = 'notifications.deliver-email'
     and data->>'type' = 'email_verification_code' order by created_on`,
  );
  return jobs
    .map(
      (job: { data: { sealed: string } }) =>
        JSON.parse(cipher.decrypt(job.data.sealed)) as {
          to: string;
          variables: { code: string };
        },
    )
    .findLast((job) => job.to === email)!.variables.code;
};
// A person of an application with an organization of theirs, through its runtime API.
const organizationIn = async (key: { authorization: string }, firstName: string, ip: string) => {
  const email = `${firstName.toLowerCase()}@example.test`;
  const visitor = { ...key, 'x-client-ip': ip };
  await http()
    .post('/v1/auth/sign-up')
    .set(visitor)
    .send({ email, password: 'correct-horse-battery', firstName, locale: 'en' })
    .expect(202);
  const verified = await http()
    .post('/v1/auth/sign-up/verify')
    .set(visitor)
    .send({ email, code: await codeFor(email) })
    .expect(200);
  const organization = await http()
    .post('/v1/organizations')
    .set({ ...key, 'x-session-token': verified.body.session.token as string })
    .send({ name: `Team of ${firstName}` })
    .expect(201);
  return {
    accountId: verified.body.account.id as string,
    organizationId: organization.body.id as string,
  };
};

// A runtime key names its application (#324): what it reads with `organizations.read`, without a
// person, is that application's alone. On this database row level security decides it, not the
// route.
describe("a runtime key reads its own application's organizations only (#389)", () => {
  it("finds nothing of another application's, exactly like an unknown id", async () => {
    const scopes = ['auth.flows', 'users.act', 'organizations.read'];
    const first = await applicationWithKey('directory-one', scopes);
    const second = await applicationWithKey('directory-two', scopes);
    const ada = await organizationIn(first.key, 'Ada', '203.0.113.201');
    const bob = await organizationIn(second.key, 'Bob', '203.0.113.202');
    for (const [organizationId, applicationId] of [
      [ada.organizationId, first.id],
      [bob.organizationId, second.id],
    ]) {
      expect(
        // oxlint-disable-next-line no-await-in-loop
        await rows('select application_id from organizations where id = $1', [organizationId]),
      ).toEqual([{ application_id: applicationId }]);
    }

    const unknown = pathsOf({
      accountId: 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4',
      organizationId: 'org_01jbz3k6w0q8m2v4t6y8a0c2e4',
    });
    const answer = async (path: string, key: { authorization: string }) => {
      const response = await http().get(path).set(key);
      const { requestId: _requestId, ...body } = response.body as Record<string, unknown>;
      return { status: response.status, body };
    };
    for (const [own, mine, other] of [
      [first, ada, second],
      [second, bob, first],
    ] as const) {
      for (const [index, path] of pathsOf(mine).entries()) {
        // Its own application's: read.
        // oxlint-disable-next-line no-await-in-loop
        expect([path, (await answer(path, own.key)).status]).toEqual([path, 200]);
        // The other application's key: not found, as an id that exists nowhere.
        // oxlint-disable-next-line no-await-in-loop
        const [hidden, missing] = await Promise.all([
          answer(path, other.key),
          answer(unknown[index]!, other.key),
        ]);
        expect([path, hidden.status]).toEqual([path, 404]);
        expect(hidden).toEqual(missing);
      }
    }
    // The default application's key reads neither.
    const instanceKey = await http()
      .post('/v1/admin/api-keys')
      .set({ host: CONSOLE_HOST, ...bearer(ADMIN_SECRET) })
      .send({ name: 'Backend of the default application', scopes: ['organizations.read'] })
      .expect(201);
    for (const path of [...pathsOf(ada), ...pathsOf(bob)]) {
      // oxlint-disable-next-line no-await-in-loop
      await http()
        .get(path)
        .set(bearer(instanceKey.body.secret as string))
        .expect(404);
    }
  });
});

// One row of a table, written as the test database's superuser: the columns given, and for every
// other column that must hold a value, one of its type. What another row already holds is left.
const FILLERS: Record<string, (unique: string) => unknown> = {
  text: (unique) => unique,
  integer: () => 1,
  bigint: () => 1,
  boolean: () => false,
  jsonb: () => '{}',
  'text[]': () => [],
  date: () => '2026-12-09',
  'timestamp with time zone': () => new Date(),
  bytea: () => Buffer.from('bytes'),
};
let inserted = 0;
const insert = async (table: string, values: Record<string, unknown>) => {
  const columns = (await rows(
    `select a.attname as name, format_type(a.atttypid, a.atttypmod) as type,
       a.attnotnull and not a.atthasdef as required
     from pg_attribute a
     where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum`,
    [table],
  )) as { name: string; type: string; required: boolean }[];
  inserted += 1;
  const written = columns.filter((column) => column.name in values || column.required);
  await database.query(
    `insert into ${table} (${written.map((column) => `"${column.name}"`).join(', ')})
     values (${written.map((column, index) => `$${index + 1}::${column.type}`).join(', ')})
     on conflict do nothing`,
    written.map((column) =>
      column.name in values
        ? values[column.name]
        : FILLERS[column.type]!(`${column.name}-${inserted}`),
    ),
  );
};

// Rows in every application-owned table, for one application: an organization with a member and
// what it bought, and a second one nobody belongs to, which holds what row level security shows
// one organization, one project or one account at a time (usage, credits, projects, requests,
// pins).
const fillEveryTable = async (applicationId: string, tag: string) => {
  const of = (table: string, values: Record<string, unknown> = {}) =>
    insert(table, { application_id: applicationId, ...values });
  const role = async (scope: string) =>
    (
      await rows(
        `select id from roles where application_id = $1 and scope = $2 order by id limit 1`,
        [applicationId, scope],
      )
    )[0].id as string;
  const [organizationRole, projectRole] = [await role('organization'), await role('project')];
  const id = (name: string) => `${name}_${tag}`;
  const [member, requester, asker] = [id('usr_member'), id('usr_requester'), id('usr_asker')];
  const [joined, alone] = [id('org_joined'), id('org_alone')];

  await of('auth_users', { id: member });
  await of('account_avatars', { account_id: member, id: `avt_${tag}`, content_type: 'image/png' });
  await of('auth_accounts', { user_id: member });
  await of('auth_sessions', { user_id: member });
  await of('auth_two_factors', { user_id: member });
  await of('auth_two_factor_challenges', { user_id: member });
  await of('auth_verifications');
  await of('authentication_attempts');
  await of('identity_settings');
  await of('oauth_providers');

  await of('organizations', { id: joined, name: 'Joined', created_by: member });
  await of('organizations', { id: alone, name: 'Alone', created_by: member });
  await of('auto_created_organizations', { account_id: member, organization_id: joined });
  await of('organization_memberships', {
    organization_id: joined,
    account_id: member,
    role_id: organizationRole,
  });
  // An account that only ever asked to join: no other row names it.
  await of('organization_access_requests', {
    organization_id: alone,
    account_id: requester,
    status: 'pending',
  });
  await of('organization_invitations', {
    organization_id: alone,
    role_id: organizationRole,
    status: 'pending',
  });
  await of('organization_activity', { organization_id: joined, category: 'members' });
  await of('organization_logos', {
    organization_id: joined,
    id: `olg_${tag}`,
    content_type: 'image/png',
  });
  await of('organization_settings');

  await of('projects', { id: id('prj_joined'), organization_id: joined, visibility: 'restricted' });
  await of('projects', { id: id('prj_alone'), organization_id: alone, visibility: 'restricted' });
  await of('project_members', {
    project_id: id('prj_joined'),
    organization_id: joined,
    account_id: member,
    role_id: projectRole,
  });
  // An account only a project's access request names.
  await of('project_access_requests', {
    project_id: id('prj_alone'),
    organization_id: alone,
    account_id: asker,
    status: 'pending',
  });
  await of('project_invitations', {
    project_id: id('prj_alone'),
    organization_id: alone,
    role_id: projectRole,
    status: 'pending',
  });
  await of('project_pins', { account_id: member, project_id: id('prj_joined') });
  await of('project_pins', { account_id: requester, project_id: id('prj_alone') });
  await of('project_pins', { account_id: asker, project_id: id('prj_alone') });
  await of('project_settings', { default_visibility: 'organization' });

  await of('api_keys', { id: id('key') });
  // Created by one of its admins, when it has one.
  await of('admin_api_keys', {
    id: id('adk'),
    created_by:
      (
        await rows(
          `select admin_id from admin_memberships where application_id = $1 order by admin_id limit 1`,
          [applicationId],
        )
      )[0]?.admin_id ?? null,
  });
  await of('usage_sources', { key: id('source') });
  await of('usage_source_credentials', { api_key_id: id('key'), source_key: id('source') });
  await of('usage_meters');
  await of('usage_pricing_versions');
  await of('usage_settings');
  await of('usage_accounts', { organization_id: alone });
  await of('usage_events', { organization_id: alone, project_id: id('prj_alone') });
  await of('usage_daily_aggregates', { organization_id: alone });
  await of('credit_grants', { organization_id: alone });
  await of('credit_ledger', { organization_id: alone });
  await of('credit_reservations', { organization_id: alone });

  await of('catalog_markets', { id: id('mkt') });
  await of('catalog_product_groups', { id: id('grp'), selection: 'SINGLE' });
  await of('catalog_products', { id: id('prd'), group_id: id('grp'), kind: 'plan' });
  await of('catalog_product_revisions', { id: id('rev'), product_id: id('prd') });
  await of('catalog_product_translations', { revision_id: id('rev') });
  await of('catalog_prices', {
    id: id('prc'),
    product_id: id('prd'),
    market_id: id('mkt'),
    type: 'recurring',
  });
  await of('catalog_settings');
  await of('catalog_allocations', { organization_id: joined });
  const bought = {
    organization_id: joined,
    product_id: id('prd'),
    revision_id: id('rev'),
    price_id: id('prc'),
  };
  await of('subscriptions', { ...bought, status: 'active' });
  await of('purchases', { ...bought, status: 'completed' });

  const provider = { provider_configuration_id: id('bpc') };
  await of('billing_provider_configurations', {
    id: id('bpc'),
    api_secret: 'sealed',
    webhook_secret: 'sealed',
  });
  await of('billing_settings');
  await of('billing_discounts', { id: id('dsc'), duration: 'ONCE', percent_off: 10 });
  await of('billing_promotion_codes', { id: id('prm'), discount_id: id('dsc') });
  await of('billing_coupon_mappings', { ...provider, discount_id: id('dsc') });
  await of('billing_price_mappings', provider);
  await of('billing_retired_price_mappings', { ...provider, origin: 'MANUAL' });
  await of('billing_provider_products', provider);
  await of('billing_imported_products', { ...provider, catalog_product_id: id('prd') });
  await of('billing_product_tax_codes', { id: id('btc'), provider: 'stripe' });
  await of('billing_checkout_links', { promotion_code_id: id('prm') });
  await of('billing_checkouts', { ...provider, id: id('chk'), organization_id: joined });
  await of('billing_customers', { ...provider, organization_id: alone });
  await of('billing_purchases', {
    ...provider,
    id: id('bpu'),
    organization_id: alone,
    checkout_id: id('chk'),
  });
  await of('billing_subscriptions', {
    ...provider,
    id: id('bsu'),
    organization_id: joined,
    checkout_id: id('chk'),
  });
  await of('billing_redemptions', {
    organization_id: joined,
    discount_id: id('dsc'),
    promotion_code_id: id('prm'),
    checkout_id: id('chk'),
  });
  await of('billing_revenue_entries', {
    ...provider,
    organization_id: joined,
    billing_purchase_id: id('bpu'),
    billing_subscription_id: id('bsu'),
  });
  await of('billing_scheduled_actions', {
    organization_id: joined,
    billing_subscription_id: id('bsu'),
  });
  await of('billing_webhook_events', provider);

  await of('contact_topics');
  await of('contact_messages');
  await of('contact_settings');
  await of('early_access_profiles');
  await of('early_access_requests');
  await of('early_access_settings');
  await of('email_settings');
  await of('email_templates');
  await of('operator_notification_preferences', { admin_id: id('adm') });
  await of('operator_notification_cursors');

  await of('app_collections', { key: 'notes', owner: 'organization', policy: 'service' });
  await of('app_records', { id: id('rec'), collection: 'notes', organization_id: alone });
  await of('app_record_keys', { record_id: id('rec'), collection: 'notes' });

  await of('webhook_settings');
  await of('webhook_endpoints', { id: id('whe') });
  await of('webhook_events', { id: id('evt'), type: 'member.joined' });
  await of('webhook_deliveries', {
    id: id('dlv'),
    event_id: id('evt'),
    endpoint_id: id('whe'),
    status: 'PENDING',
  });
  await of('webhook_delivery_attempts', { delivery_id: id('dlv') });
};

// Every table carrying `application_id`, whatever its schema, as PostgreSQL's catalog lists them.
const ownedTables = async () =>
  (
    await rows(
      `select format('%I.%I', n.nspname, c.relname) as name
       from pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
       where a.attname = 'application_id' and a.attnum > 0 and not a.attisdropped
         and c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema')
       order by 1`,
    )
  ).map((row: { name: string }) => row.name);
// The rows an application holds, by table.
const heldBy = async (applicationId: string) => {
  const held: Record<string, number> = {};
  for (const table of await ownedTables()) {
    // oxlint-disable-next-line no-await-in-loop
    const [{ n }] = await rows(
      `select count(*)::int as n from ${table} where application_id = $1`,
      [applicationId],
    );
    if (n > 0) {
      held[table] = n;
    }
  }
  return held;
};
// Every row of every other application, by table: how many, and a digest of their content.
const heldByOthers = async (applicationId: string) => {
  const held: Record<string, { n: number; digest: string }> = {};
  for (const table of await ownedTables()) {
    // oxlint-disable-next-line no-await-in-loop
    const [row] = await rows(
      `select count(*)::int as n, md5(coalesce(string_agg(t::text, '|' order by t::text), '')) as digest
       from ${table} t where application_id <> $1`,
      [applicationId],
    );
    held[table] = row;
  }
  return held;
};
const jobsOf = async (applicationId: string | null) =>
  (
    await rows(
      `select count(*)::int as n from pgboss.job
       where data->>'piloApplicationId' is not distinct from $1`,
      [applicationId],
    )
  )[0].n as number;
const deleteApplication = (id: string, headers: Record<string, string> = operator) =>
  http().delete(`/v1/operator/applications/${id}`).set(headers);
const signedIn = async (externalId: string) => {
  const { token } = (await openSession(externalId).expect(201)).body;
  return sessionOf(
    await http().post('/v1/admin/session/exchange').set(onConsole()).send({ token }).expect(201),
  );
};
const runtimeKey = async (headers: Record<string, string>, name: string) =>
  bearer(
    (
      await http()
        .post('/v1/admin/api-keys')
        .set(headers)
        .send({ name, scopes: ['auth.flows', 'users.act', 'organizations.read'] })
        .expect(201)
    ).body.secret as string,
  );

// Deleting an application (#384), on the same database: its owner is neither superuser nor
// BYPASSRLS, so the API finds and deletes every row under row level security as it is. What is
// left is read by the test database's superuser, in every table the catalog lists with an
// `application_id` column: a table added later is checked without touching this test.
describe('operator API: deleting an application (#384)', () => {
  let gone: string;
  let kept: string;
  let goneKey: { authorization: string };
  let keptKey: { authorization: string };
  let lone: { cookie: string; csrfToken: string };
  let shared: { cookie: string; csrfToken: string };
  let unspentToken: string;
  let ada: { accountId: string; organizationId: string };
  let bob: { accountId: string; organizationId: string };
  let before: {
    gone: Record<string, number>;
    others: Awaited<ReturnType<typeof heldByOthers>>;
    jobs: { gone: number; kept: number; main: number };
  };

  // Two applications and the instance's own, each with rows in every application-owned table
  // and a person signed up through its runtime API (which queues an email job for it). The
  // doomed one is administered by a person of its own, a person who also administers the other
  // one, and an admin of the instance who signs in with a password.
  beforeAll(async () => {
    gone = await created('doomed', 'doomed-owner');
    kept = await created('spared', 'spared-owner');
    await putPrincipal(gone, 'both-admin', 'admin').expect(200);
    await putPrincipal(kept, 'both-admin', 'read-only').expect(200);
    await database.query(
      `insert into admin_memberships (application_id, admin_id, role, created_at)
       select $1, id, 'admin', now() from admins where external_id is null`,
      [gone],
    );
    lone = await signedIn('doomed-owner');
    shared = await signedIn('both-admin');
    unspentToken = (await openSession('doomed-owner').expect(201)).body.token;
    goneKey = await runtimeKey({ ...onConsole(lone), 'x-pilo-application': gone }, 'Doomed');
    keptKey = await runtimeKey(
      { ...onConsole(await signedIn('spared-owner')), 'x-pilo-application': kept },
      'Spared',
    );
    const mainKey = await runtimeKey({ host: CONSOLE_HOST, ...bearer(ADMIN_SECRET) }, 'Main');
    ada = await organizationIn(goneKey, 'Doomedada', '203.0.113.211');
    bob = await organizationIn(keptKey, 'Sparedbob', '203.0.113.212');
    await organizationIn(mainKey, 'Maincarol', '203.0.113.213');
    await fillEveryTable(gone, 'doomed');
    await fillEveryTable(kept, 'spared');
    await fillEveryTable(DEFAULT_APPLICATION_ID, 'main');
    before = {
      gone: await heldBy(gone),
      others: await heldByOthers(gone),
      jobs: { gone: await jobsOf(gone), kept: await jobsOf(kept), main: await jobsOf(null) },
    };
  });

  it('holds rows of the application in every application-owned table before', async () => {
    const tables = await ownedTables();
    expect(tables.length).toBeGreaterThan(70);
    // A table added later is checked below as it is; give it a row here to check it holding one.
    expect(tables.filter((table) => !(table in before.gone))).toEqual([]);
    expect(before.jobs.gone).toBeGreaterThan(0);
    expect(before.jobs.kept).toBeGreaterThan(0);
    expect(before.jobs.main).toBeGreaterThan(0);
  });

  it('refuses a malformed id, an unknown application and the default one, deleting nothing', async () => {
    for (const id of ['doomed', 'org_01jbz3k6w0q8m2v4t6y8a0c2e4', `${gone}x`, 'app_%27']) {
      // oxlint-disable-next-line no-await-in-loop
      expect([id, (await deleteApplication(id).expect(400)).body.code]).toEqual([
        id,
        'INVALID_REQUEST',
      ]);
    }
    const unknown = await deleteApplication(UNKNOWN_APPLICATION).expect(404);
    expect(unknown.body.code).toBe('APPLICATION_NOT_FOUND');
    const main = await deleteApplication(DEFAULT_APPLICATION_ID).expect(409);
    expect(main.body.code).toBe('APPLICATION_IS_DEFAULT');
    expect((await deleteApplication(gone, {}).expect(401)).body.code).toBe('UNAUTHENTICATED');
    expect(
      await rows(`select slug from applications where id = any($1) order by slug`, [
        [gone, DEFAULT_APPLICATION_ID],
      ]),
    ).toEqual([{ slug: 'default' }, { slug: 'doomed' }]);
    expect(await heldBy(gone)).toEqual(before.gone);
    expect(await heldByOthers(gone)).toEqual(before.others);
  });

  it('removes every row carrying the application, and nothing of another one', async () => {
    const deleted = await deleteApplication(gone).expect(204);
    expect(deleted.text).toBe('');
    // No table with an application_id column holds a row of it, whichever tables exist.
    expect(await heldBy(gone)).toEqual({});
    expect(await rows(`select id from applications where id = $1`, [gone])).toEqual([]);
    // The other application's rows and the default application's are as they were, to the byte.
    expect(await heldByOthers(gone)).toEqual(before.others);
    expect(
      await rows(`select slug from applications where id = any($1) order by slug`, [
        [kept, DEFAULT_APPLICATION_ID],
      ]),
    ).toEqual([{ slug: 'default' }, { slug: 'spared' }]);
    // Its queued jobs are gone, the others' are not.
    expect({
      gone: await jobsOf(gone),
      kept: await jobsOf(kept),
      main: await jobsOf(null),
    }).toEqual({ ...before.jobs, gone: 0 });
  });

  it('answers the same request again as an unknown application', async () => {
    expect((await deleteApplication(gone).expect(404)).body.code).toBe('APPLICATION_NOT_FOUND');
  });

  it('removes the people who administered nothing else, with their sessions and tokens', async () => {
    expect(await rows(`select id from admins where external_id = 'doomed-owner'`)).toEqual([]);
    await http().get('/v1/admin/session').set(onConsole(lone)).expect(401);
    await http().get('/v1/admin/me').set(onConsole(lone)).expect(401);
    await http()
      .post('/v1/admin/session/exchange')
      .set(onConsole())
      .send({ token: unspentToken })
      .expect(401);
    expect((await openSession('doomed-owner').expect(404)).body.code).toBe('PRINCIPAL_NOT_FOUND');
    expect((await listApplications('doomed-owner').expect(200)).body.items).toEqual([]);
  });

  it('keeps a person who administers another application, and their session', async () => {
    const me = await http().get('/v1/admin/me').set(onConsole(shared)).expect(200);
    expect(me.body.applications).toEqual([
      { id: kept, slug: 'spared', name: 'App spared', role: 'read-only', default: false },
    ]);
    expect((await listApplications('both-admin').expect(200)).body.items).toEqual([
      expect.objectContaining({ id: kept, role: 'read-only' }),
    ]);
    // The deleted application opens to nobody, even to who administered it.
    await http()
      .get('/v1/admin/admins')
      .set({ ...onConsole(shared), 'x-pilo-application': gone })
      .expect(404);
  });

  it('keeps an admin who signs in with a password', async () => {
    expect(
      await rows(
        `select a.email, (select count(*)::int from admin_memberships m where m.admin_id = a.id
           and m.application_id = $1) as memberships
         from admins a where a.external_id is null`,
        [gone],
      ),
    ).toEqual([{ email: CONSOLE_OWNER.email, memberships: 0 }]);
    // Signing in with a password is the self-hosted instance's, on the same database.
    await http(withoutKey)
      .post('/v1/admin/session')
      .set(onConsole())
      .send({ email: CONSOLE_OWNER.email, password: CONSOLE_OWNER.password })
      .expect(201);
  });

  it("closes the application's runtime API, and leaves the other one's open", async () => {
    await http().get(`/v1/directory/organizations/${ada.organizationId}`).set(goneKey).expect(401);
    await http().get(`/v1/directory/organizations/${bob.organizationId}`).set(keptKey).expect(200);
  });

  it('frees the slug for a new application, which starts empty', async () => {
    const again = await created('doomed', 'doomed-owner');
    expect(again).not.toBe(gone);
    const held = await heldBy(again);
    expect(Object.keys(held).toSorted()).toEqual(['public.admin_memberships', 'public.roles']);
    await deleteApplication(again).expect(204);
    expect(await heldBy(again)).toEqual({});
  });

  it('records the deletion with its slug and how much was removed, never what', async () => {
    const entries = (await audited(gone)).filter(
      (entry: { event: string }) => entry.event === 'operator.application_deleted',
    );
    const entry = {
      event: 'operator.application_deleted',
      action: 'DELETE /v1/operator/applications/:applicationId',
      resource: `/v1/operator/applications/${gone}`,
      credential: 'operator',
      subject: null,
      required_scope: null,
    };
    const total = Object.values(before.gone).reduce((sum, n) => sum + n, 0);
    expect(entries).toEqual([
      {
        ...entry,
        result: 'success',
        status: 204,
        details: {
          applicationId: gone,
          slug: 'doomed',
          rowsRemoved: total,
          rowsByTable: Object.entries(before.gone)
            .map(([table, n]) => `${table.replace('public.', '')}: ${n}`)
            .toSorted(),
          jobsRemoved: before.jobs.gone,
          principalsRemoved: 1,
        },
      },
      { ...entry, result: 'failure', status: 404, details: { applicationId: gone } },
    ]);
    expect(await audited(DEFAULT_APPLICATION_ID)).toContainEqual({
      ...entry,
      resource: `/v1/operator/applications/${DEFAULT_APPLICATION_ID}`,
      result: 'failure',
      status: 409,
      details: { applicationId: DEFAULT_APPLICATION_ID },
    });
    // Nothing of a row's content: an email address, a name, a secret.
    for (const content of ['doomedada@example.test', 'Team of Doomedada', 'usr_member_doomed']) {
      expect(
        // oxlint-disable-next-line no-await-in-loop
        await rows(
          `select id from security_audit_events e
           where event = 'operator.application_deleted' and e::text like '%' || $1 || '%'`,
          [content],
        ),
      ).toEqual([]);
    }
  });

  it('deletes an application holding pins of accounts deleted since (#408)', async () => {
    const pinned = await created('pinned', 'pinned-owner');
    await fillEveryTable(pinned, 'pinned');
    // Pins of an account that was deleted before its pins went with it, and that no other row
    // names: their policy shows them to that account only, so the purge never sees them. They
    // follow their projects (`on delete cascade`).
    for (const project of ['prj_joined_pinned', 'prj_alone_pinned']) {
      // oxlint-disable-next-line no-await-in-loop
      await insert('project_pins', {
        application_id: pinned,
        account_id: 'usr_deleted_since',
        project_id: project,
      });
    }
    expect((await heldBy(pinned))['public.project_pins']).toBe(5);
    const others = await heldByOthers(pinned);

    await deleteApplication(pinned).expect(204);

    expect(await heldBy(pinned)).toEqual({});
    expect(await rows(`select 1 from project_pins where account_id = 'usr_deleted_since'`)).toEqual(
      [],
    );
    expect(await heldByOthers(pinned)).toEqual(others);
    expect(await rows(`select slug from applications where id = $1`, [pinned])).toEqual([]);
  });

  it('deletes nothing when a row it cannot see still references what it deletes', async () => {
    const blocked = await created('blocked', 'blocked-owner');
    await fillEveryTable(blocked, 'blocked');
    // The purge's safety net, for a table whose rows could one day outlive what shows them. No
    // route writes such a row today: a billing customer of an organization that no row names
    // (organizations are only ever deleted logically). Its policy shows it to that organization
    // only, and its foreign key to the provider configuration still holds.
    await insert('billing_customers', {
      application_id: blocked,
      organization_id: 'org_named_nowhere',
      provider_configuration_id: 'bpc_blocked',
    });
    const held = await heldBy(blocked);
    const refused = await deleteApplication(blocked).expect(409);
    expect(refused.body.code).toBe('APPLICATION_DELETION_BLOCKED');
    expect(await heldBy(blocked)).toEqual(held);
    expect(await rows(`select slug from applications where id = $1`, [blocked])).toEqual([
      { slug: 'blocked' },
    ]);
    expect(await memberships('blocked-owner')).toEqual([
      { application_id: blocked, role: 'owner' },
    ]);
    expect(await audited(blocked)).toContainEqual(
      expect.objectContaining({
        event: 'operator.application_deleted',
        result: 'failure',
        status: 409,
        details: {
          applicationId: blocked,
          blockedTable: 'billing_provider_configurations',
          blockedBy: 'billing_customers_provider_configuration_id_billing_provider_co',
        },
      }),
    );
    // Once that row is gone, so is the application.
    await database.query(
      `delete from billing_customers
       where application_id = $1 and organization_id = 'org_named_nowhere'`,
      [blocked],
    );
    await deleteApplication(blocked).expect(204);
    expect(await heldBy(blocked)).toEqual({});
  });
});

// A person as a whole (#411), on the same database, under row level security as it is: their
// display copy changed once, and their removal from every application at once or not at all.
const updatePrincipal = (externalId: string, body: object) =>
  http().patch(`/v1/operator/principals/${externalId}`).set(operator).send(body);
const deletePrincipal = (externalId: string) =>
  http().delete(`/v1/operator/principals/${externalId}`).set(operator);
const applicationsOf = async (externalId: string) =>
  (await listApplications(externalId).expect(200)).body.items as {
    id: string;
    slug: string;
    name: string;
    soleOwner: boolean;
  }[];
const soleOwnerBySlug = async (externalId: string) =>
  Object.fromEntries(
    (await applicationsOf(externalId)).map(({ slug, soleOwner }) => [slug, soleOwner]),
  );
const profile = (externalId: string) =>
  rows(`select email, name from admins where external_id = $1`, [externalId]);
const signedInAs = async (externalId: string) => {
  const { token } = (await openSession(externalId).expect(201)).body;
  return sessionOf(
    await http().post('/v1/admin/session/exchange').set(onConsole()).send({ token }).expect(201),
  );
};
// What a person holds: their memberships, sessions and unspent sign-in tokens.
const heldByPerson = async (externalId: string) =>
  (
    await rows(
      `select (select count(*)::int from admins where external_id = $1) as people,
              (select count(*)::int from admin_memberships m join admins a on a.id = m.admin_id
                where a.external_id = $1) as memberships,
              (select count(*)::int from admin_sessions s join admins a on a.id = s.admin_id
                where a.external_id = $1) as sessions,
              (select count(*)::int from admin_sign_in_tokens t join admins a on a.id = t.admin_id
                where a.external_id = $1) as tokens`,
      [externalId],
    )
  )[0];
const ownersOf = (application: string) =>
  rows(
    `select a.external_id from admin_memberships m join admins a on a.id = m.admin_id
     where m.application_id = $1 and m.role = 'owner' order by a.external_id`,
    [application],
  );
const passwordAdmin = () =>
  rows(`select id, email, name, updated_at from admins where external_id is null order by id`);

describe('operator API: a person as a whole (#411)', () => {
  it('says whose only owner a person is, as the roles of an application change', async () => {
    const application = await created('sole', 'sole-first');
    expect(await soleOwnerBySlug('sole-first')).toEqual({ sole: true });
    // An admin who is no owner changes nothing.
    await putPrincipal(application, 'sole-second', 'admin').expect(200);
    expect(await soleOwnerBySlug('sole-first')).toEqual({ sole: true });
    expect(await soleOwnerBySlug('sole-second')).toEqual({ sole: false });
    // A second owner: neither is the only one.
    await putPrincipal(application, 'sole-second', 'owner').expect(200);
    expect(await soleOwnerBySlug('sole-first')).toEqual({ sole: false });
    expect(await soleOwnerBySlug('sole-second')).toEqual({ sole: false });
    // After a role change, the one who stays an owner is.
    await putPrincipal(application, 'sole-first', 'read-only').expect(200);
    expect(await soleOwnerBySlug('sole-first')).toEqual({ sole: false });
    expect(await soleOwnerBySlug('sole-second')).toEqual({ sole: true });
    // Per application, and whoever the other owner is: an admin with a password counts.
    const other = await created('sole-other', 'sole-second');
    const shared = await created('sole-shared', 'sole-second');
    await database.query(
      `insert into admin_memberships (application_id, admin_id, role, created_at)
       select $1, id, 'owner', now() from admins where external_id is null order by id limit 1`,
      [shared],
    );
    expect(await soleOwnerBySlug('sole-second')).toEqual({
      sole: true,
      'sole-other': true,
      'sole-shared': false,
    });
    expect(await applicationsOf('sole-second')).toContainEqual({
      id: other,
      slug: 'sole-other',
      name: 'App sole-other',
      role: 'owner',
      soleOwner: true,
      createdAt: expect.any(String),
      group: null,
    });
  });

  it("changes a person's email, name or both, once for every application", async () => {
    const first = await created('profile-first', 'profiled');
    const second = await created('profile-second');
    await putPrincipal(second, 'profiled', 'read-only').expect(200);
    const session = await signedInAs('profiled');
    expect(await profile('profiled')).toEqual([
      { email: 'profiled@example.test', name: 'profiled' },
    ]);

    await updatePrincipal('profiled', { email: ' New@Example.TEST ' }).expect(200, {
      externalId: 'profiled',
      email: 'new@example.test',
      name: 'profiled',
    });
    await updatePrincipal('profiled', { name: ' Ada Lovelace ' }).expect(200, {
      externalId: 'profiled',
      email: 'new@example.test',
      name: 'Ada Lovelace',
    });
    await updatePrincipal('profiled', { email: 'both@example.test', name: 'Both' }).expect(200, {
      externalId: 'profiled',
      email: 'both@example.test',
      name: 'Both',
    });
    // One row, whatever the application, and nothing else of them changed.
    expect(await profile('profiled')).toEqual([{ email: 'both@example.test', name: 'Both' }]);
    expect(await memberships('profiled')).toEqual(
      [
        { application_id: first, role: 'owner' },
        { application_id: second, role: 'read-only' },
      ].toSorted((a, b) => a.application_id.localeCompare(b.application_id)),
    );
    for (const application of [first, second]) {
      // oxlint-disable-next-line no-await-in-loop
      const team = await http()
        .get('/v1/admin/admins')
        .set({ ...onConsole(session), 'x-pilo-application': application })
        .expect(200);
      expect(team.body.items).toContainEqual(
        expect.objectContaining({ email: 'both@example.test', name: 'Both' }),
      );
    }
    // Their open session shows it at its next request.
    const current = await http().get('/v1/admin/session').set(onConsole(session)).expect(200);
    expect(current.body.admin).toMatchObject({ email: 'both@example.test', name: 'Both' });
  });

  it('takes an email somebody else carries: a display copy collides with nobody (#377)', async () => {
    const application = await created('profile-twin', 'twin-a');
    await putPrincipal(application, 'twin-b', 'admin').expect(200);
    const before = await passwordAdmin();
    await updatePrincipal('twin-a', { email: 'twin-b@example.test' }).expect(200);
    await updatePrincipal('twin-b', { email: CONSOLE_OWNER.email.toUpperCase() }).expect(200, {
      externalId: 'twin-b',
      email: CONSOLE_OWNER.email,
      name: 'twin-b',
    });
    expect(await profile('twin-a')).toEqual([{ email: 'twin-b@example.test', name: 'twin-a' }]);
    // The admin who signs in with that email is untouched, and still signs in.
    expect(await passwordAdmin()).toEqual(before);
    await http(withoutKey)
      .post('/v1/admin/session')
      .set(onConsole())
      .send({ email: CONSOLE_OWNER.email, password: CONSOLE_OWNER.password })
      .expect(201);
  });

  it('refuses nothing to change, an invalid value, an unknown person and a password admin', async () => {
    await created('profile-refused', 'refused');
    const before = await profile('refused');
    for (const body of [
      {},
      { email: 'not-an-email' },
      { email: `${'a'.repeat(250)}@example.test` },
      { email: null },
      { name: '' },
      { name: '   ' },
      { name: 'a'.repeat(121) },
      { name: 7 },
      // One valid field does not carry an invalid one, nor a field the route does not know.
      { email: 'valid@example.test', name: '' },
      { name: 'Valid', role: 'owner' },
      { name: 'Valid', externalId: 'someone-else' },
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const invalid = await updatePrincipal('refused', body);
      expect([body, invalid.status, invalid.body.code]).toEqual([body, 400, 'INVALID_REQUEST']);
    }
    expect(await profile('refused')).toEqual(before);
    expect((await updatePrincipal('bad%20id!', { name: 'Valid' }).expect(400)).body.code).toBe(
      'INVALID_REQUEST',
    );
    const unknown = await updatePrincipal('nobody-here', { name: 'Nobody' }).expect(404);
    expect(unknown.body.code).toBe('PRINCIPAL_NOT_FOUND');
    expect(await rows(`select id from admins where external_id = 'nobody-here'`)).toEqual([]);
    // An admin who signs in with a password is nobody the operator manages, whatever names them.
    const admins = await passwordAdmin();
    expect(admins.length).toBeGreaterThan(0);
    for (const { id, email } of admins) {
      for (const name of [id as string, email as string]) {
        // oxlint-disable-next-line no-await-in-loop
        const refused = await updatePrincipal(encodeURIComponent(name), {
          email: 'taken-over@example.test',
          name: 'Taken over',
        }).expect(404);
        expect(refused.body.code).toBe('PRINCIPAL_NOT_FOUND');
        // oxlint-disable-next-line no-await-in-loop
        expect((await deletePrincipal(encodeURIComponent(name)).expect(404)).body.code).toBe(
          'PRINCIPAL_NOT_FOUND',
        );
      }
    }
    expect(await passwordAdmin()).toEqual(admins);
  });

  it('removes a person from every application, with their sessions and sign-in tokens', async () => {
    const owned = await created('leave-owned', 'stayer');
    const administered = await created('leave-administered', 'stayer');
    const read = await created('leave-read', 'stayer');
    await putPrincipal(owned, 'leaver', 'owner').expect(200);
    await putPrincipal(administered, 'leaver', 'admin').expect(200);
    await putPrincipal(read, 'leaver', 'read-only').expect(200);
    const leaver = await signedInAs('leaver');
    await signedInAs('leaver');
    await openSession('leaver').expect(201);
    const stayer = await signedInAs('stayer');
    await openSession('stayer').expect(201);
    expect(await heldByPerson('leaver')).toEqual({
      people: 1,
      memberships: 3,
      sessions: 2,
      tokens: 1,
    });
    const [{ id: adminId }] = await rows(`select id from admins where external_id = 'leaver'`);
    const stayerBefore = await heldByPerson('stayer');

    await deletePrincipal('leaver').expect(204, '');

    expect(await heldByPerson('leaver')).toEqual({
      people: 0,
      memberships: 0,
      sessions: 0,
      tokens: 0,
    });
    for (const table of ['admin_memberships', 'admin_sessions', 'admin_sign_in_tokens']) {
      // oxlint-disable-next-line no-await-in-loop
      expect(await rows(`select 1 from ${table} where admin_id = $1`, [adminId])).toEqual([]);
    }
    await http().get('/v1/admin/session').set(onConsole(leaver)).expect(401);
    expect((await listApplications('leaver').expect(200)).body).toEqual({ items: [] });
    expect((await openSession('leaver').expect(404)).body.code).toBe('PRINCIPAL_NOT_FOUND');
    // The applications and the other person are as they were.
    expect(await heldByPerson('stayer')).toEqual(stayerBefore);
    await http().get('/v1/admin/session').set(onConsole(stayer)).expect(200);
    expect(await soleOwnerBySlug('stayer')).toEqual({
      'leave-owned': true,
      'leave-administered': true,
      'leave-read': true,
    });
    // Asked again, they are nobody.
    expect((await deletePrincipal('leaver').expect(404)).body.code).toBe('PRINCIPAL_NOT_FOUND');
    expect((await deletePrincipal('nobody-here').expect(404)).body.code).toBe(
      'PRINCIPAL_NOT_FOUND',
    );
    expect((await deletePrincipal('bad%20id!').expect(400)).body.code).toBe('INVALID_REQUEST');
    expect(
      await rows(
        `select event, result, status, credential, details from security_audit_events
         where event = 'operator.principal_deleted' and details->>'externalId' = 'leaver'
         order by occurred_at`,
      ),
    ).toEqual([
      {
        event: 'operator.principal_deleted',
        result: 'success',
        status: 204,
        credential: 'operator',
        details: {
          externalId: 'leaver',
          adminId,
          applicationsRemoved: 3,
          sessionsRemoved: 2,
          signInTokensRemoved: 1,
        },
      },
      {
        event: 'operator.principal_deleted',
        result: 'failure',
        status: 404,
        credential: 'operator',
        details: { externalId: 'leaver' },
      },
    ]);
  });

  it('removes a person who administers no application any more', async () => {
    await database.query(
      `insert into admins (id, email, name, role, password_hash, external_id, created_at, updated_at)
       values ('adm_orphan', 'orphan@example.test', 'Orphan', 'read-only', null, 'orphan', now(), now())`,
    );
    expect(await soleOwnerBySlug('orphan')).toEqual({});
    await deletePrincipal('orphan').expect(204);
    expect(await rows(`select id from admins where external_id = 'orphan'`)).toEqual([]);
  });

  it('refuses while they are the only owner of an application, naming each, and removes nothing', async () => {
    // By name: the answer lists them as the listing does.
    const second = await created('block-b', 'keeper');
    const first = await created('block-a', 'keeper');
    const shared = await created('block-shared', 'keeper');
    const guest = await created('block-guest', 'block-host');
    await putPrincipal(shared, 'block-host', 'owner').expect(200);
    await putPrincipal(guest, 'keeper', 'admin').expect(200);
    const session = await signedInAs('keeper');
    await openSession('keeper').expect(201);
    const before = await heldByPerson('keeper');
    expect(before).toEqual({ people: 1, memberships: 4, sessions: 1, tokens: 1 });
    const held = await memberships('keeper');

    const refused = await deletePrincipal('keeper').expect(409);
    expect(refused.body).toEqual({
      code: 'PRINCIPAL_SOLE_OWNER',
      message: expect.any(String),
      requestId: expect.any(String),
      details: {
        applications: [
          { id: first, slug: 'block-a', name: 'App block-a' },
          { id: second, slug: 'block-b', name: 'App block-b' },
        ],
      },
    });
    // The applications the listing marks, and no other.
    expect(
      (await applicationsOf('keeper'))
        .filter(({ soleOwner }) => soleOwner)
        .map(({ id, slug, name }) => ({ id, slug, name })),
    ).toEqual(refused.body.details.applications);
    expect(await heldByPerson('keeper')).toEqual(before);
    expect(await memberships('keeper')).toEqual(held);
    await http().get('/v1/admin/session').set(onConsole(session)).expect(200);
    const [{ id: adminId }] = await rows(`select id from admins where external_id = 'keeper'`);
    expect(
      await rows(
        `select result, status, details from security_audit_events
         where event = 'operator.principal_deleted' and details->>'externalId' = 'keeper'`,
      ),
    ).toEqual([
      {
        result: 'failure',
        status: 409,
        details: { externalId: 'keeper', soleOwnerOf: [first, second] },
      },
    ]);

    // One application gets another owner: the other still holds them.
    await putPrincipal(first, 'block-heir', 'owner').expect(200);
    expect((await deletePrincipal('keeper').expect(409)).body.details).toEqual({
      applications: [{ id: second, slug: 'block-b', name: 'App block-b' }],
    });
    // The other is deleted: nothing holds them any more.
    await http().delete(`/v1/operator/applications/${second}`).set(operator).expect(204);
    await deletePrincipal('keeper').expect(204);
    expect(await heldByPerson('keeper')).toEqual({
      people: 0,
      memberships: 0,
      sessions: 0,
      tokens: 0,
    });
    expect(await rows(`select 1 from admin_sessions where admin_id = $1`, [adminId])).toEqual([]);
    expect(await ownersOf(first)).toEqual([{ external_id: 'block-heir' }]);
    expect(await ownersOf(shared)).toEqual([{ external_id: 'block-host' }]);
    expect(await ownersOf(guest)).toEqual([{ external_id: 'block-host' }]);
  });

  it('removes them from every application or from none', async () => {
    const first = await created('whole-first', 'whole-host');
    const second = await created('whole-second', 'whole-host');
    await putPrincipal(first, 'whole', 'admin').expect(200);
    await putPrincipal(second, 'whole', 'owner').expect(200);
    await signedInAs('whole');
    await openSession('whole').expect(201);
    const before = await heldByPerson('whole');
    const held = await memberships('whole');
    // The person's own row cannot be deleted, after their sessions, tokens and memberships were:
    // the transaction fails as a whole.
    await database.query(`
      create function refuse_admin_removal() returns trigger language plpgsql as $$
      begin raise exception 'removal refused'; end $$;
      create trigger refuse_admin_removal before delete on admins
        for each row execute function refuse_admin_removal();
    `);
    try {
      const failed = await deletePrincipal('whole').expect(500);
      expect(failed.body.code).toBe('INTERNAL_ERROR');
      expect(JSON.stringify(failed.body)).not.toContain('removal refused');
    } finally {
      await database.query(`
        drop trigger refuse_admin_removal on admins;
        drop function refuse_admin_removal();
      `);
    }
    expect(await heldByPerson('whole')).toEqual(before);
    expect(await memberships('whole')).toEqual(held);
    await deletePrincipal('whole').expect(204);
    expect(await heldByPerson('whole')).toEqual({
      people: 0,
      memberships: 0,
      sessions: 0,
      tokens: 0,
    });
  });

  it('keeps an owner when a role change or another removal races the removal', async () => {
    for (const round of [1, 2, 3]) {
      // Two owners: one is removed as a whole while the other is demoted.
      // oxlint-disable-next-line no-await-in-loop
      const application = await created(`raced-whole-${round}`, `gone-${round}`);
      // oxlint-disable-next-line no-await-in-loop
      await putPrincipal(application, `left-${round}`, 'owner').expect(200);
      // oxlint-disable-next-line no-await-in-loop
      const [removal, demotion] = await Promise.all([
        deletePrincipal(`gone-${round}`),
        putPrincipal(application, `left-${round}`, 'admin'),
      ]);
      // Whichever came first, the other was refused by the same rule.
      expect([
        [204, 409, 'APPLICATION_LAST_OWNER'],
        [409, 200, 'PRINCIPAL_SOLE_OWNER'],
      ]).toContainEqual([
        removal.status,
        demotion.status,
        (removal.status === 409 ? removal : demotion).body.code,
      ]);
      // oxlint-disable-next-line no-await-in-loop
      expect(await ownersOf(application)).toEqual([
        { external_id: removal.status === 204 ? `left-${round}` : `gone-${round}` },
      ]);
    }
    // Two owners removed as a whole at once: one stays.
    const application = await created('raced-both', 'both-a');
    await putPrincipal(application, 'both-b', 'owner').expect(200);
    const removed = await Promise.all([deletePrincipal('both-a'), deletePrincipal('both-b')]);
    expect(removed.map((response) => response.status).toSorted()).toEqual([204, 409]);
    expect(removed.find((response) => response.status === 409)!.body).toMatchObject({
      code: 'PRINCIPAL_SOLE_OWNER',
      details: { applications: [{ id: application, slug: 'raced-both', name: 'App raced-both' }] },
    });
    expect(await ownersOf(application)).toHaveLength(1);
  });

  it('records a change with the fields it names, never their value', async () => {
    await created('profile-audited', 'profile-audited');
    await updatePrincipal('profile-audited', { email: 'secret-value@example.test' }).expect(200);
    await updatePrincipal('profile-audited', { email: 'x@example.test', name: 'Y' }).expect(200);
    await updatePrincipal('profile-audited', {}).expect(400);
    const [{ id: adminId }] = await rows(
      `select id from admins where external_id = 'profile-audited'`,
    );
    const entry = {
      event: 'operator.principal_updated',
      action: 'PATCH /v1/operator/principals/:externalId',
      resource: '/v1/operator/principals/profile-audited',
      credential: 'operator',
      subject: null,
    };
    expect(
      await rows(
        `select event, action, resource, result, status, credential, subject, details
         from security_audit_events
         where details->>'externalId' = 'profile-audited' and action like 'PATCH %'
         order by occurred_at`,
      ),
    ).toEqual([
      {
        ...entry,
        result: 'success',
        status: 200,
        details: { externalId: 'profile-audited', adminId, fields: ['email'] },
      },
      {
        ...entry,
        result: 'success',
        status: 200,
        details: { externalId: 'profile-audited', adminId, fields: ['email', 'name'] },
      },
    ]);
    expect(
      await rows(
        `select id from security_audit_events e where e::text like '%secret-value@example.test%'`,
      ),
    ).toEqual([]);
  });
});

// A Stripe event signed with a webhook secret, as Stripe sends it.
const stripeCall = (key: string, id: string, secret: string) => {
  const payload = JSON.stringify({
    id,
    object: 'event',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_1', object: 'checkout.session' } },
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return http()
    .post(`/v1/billing/webhooks/stripe/${key}`)
    .set({
      'content-type': 'application/json',
      'stripe-signature': `t=${timestamp},v1=${signature}`,
    })
    .send(payload);
};
// A Stripe account connected to an application, with the webhook secret Stripe signs with.
const connect = (application: string, id: string, key: string, webhookSecret: string) =>
  database.query(
    `insert into billing_provider_configurations
       (id, application_id, key, provider, external_account_id, livemode, api_secret,
        webhook_secret, active, created_at)
     values ($1, $2, $3, 'stripe', $4, false, $5, $6, true, now())`,
    [
      id,
      application,
      key,
      `acct_${id}`,
      cipher.encrypt('sk_test_x'),
      cipher.encrypt(webhookSecret),
    ],
  );
const inbox = () =>
  rows(
    `select application_id, provider_configuration_id, external_event_id
     from billing_webhook_events
     where provider_configuration_id in ('bpc_percy', 'bpc_other', 'bpc_default')
     order by external_event_id`,
  );

describe("an operated instance receives each application's payment webhooks (#464)", () => {
  it("stores the event for the application whose account signed it, the default one's or not", async () => {
    const percy = await created('webhook-percy');
    const other = await created('webhook-other');
    // Keys are unique within an application only: two applications chose the same one.
    await connect(percy, 'bpc_percy', 'stripe-shared', 'whsec_percy');
    await connect(other, 'bpc_other', 'stripe-shared', 'whsec_other');
    await connect(DEFAULT_APPLICATION_ID, 'bpc_default', 'stripe-default', 'whsec_default');

    await stripeCall('stripe-shared', 'evt_1', 'whsec_percy').expect(200);
    await stripeCall('stripe-shared', 'evt_2', 'whsec_other').expect(200);
    await stripeCall('stripe-default', 'evt_3', 'whsec_default').expect(200);
    // A replay is acknowledged without effect.
    await stripeCall('stripe-shared', 'evt_1', 'whsec_percy').expect(200);
    expect(await inbox()).toEqual([
      { application_id: percy, provider_configuration_id: 'bpc_percy', external_event_id: 'evt_1' },
      { application_id: other, provider_configuration_id: 'bpc_other', external_event_id: 'evt_2' },
      {
        application_id: DEFAULT_APPLICATION_ID,
        provider_configuration_id: 'bpc_default',
        external_event_id: 'evt_3',
      },
    ]);
    // Each event is processed for its own application.
    const jobs = await rows(
      `select data->>'piloApplicationId' as application from pgboss.job
       where name = 'billing.process-webhook-event' and data->>'webhookEventId' in (
         select id from billing_webhook_events
         where provider_configuration_id in ('bpc_percy', 'bpc_other', 'bpc_default'))
       order by created_on`,
    );
    expect(jobs.map((job) => job.application)).toEqual([percy, other, null]);

    // Signed by no account of that key, or naming no key: refused as before, stored nowhere.
    const forged = await stripeCall('stripe-shared', 'evt_4', 'whsec_default').expect(400);
    expect(forged.body.code).toBe('WEBHOOK_SIGNATURE_INVALID');
    const unknown = await stripeCall('stripe-unknown', 'evt_5', 'whsec_percy').expect(404);
    expect(unknown.body.code).toBe('CONFIGURATION_NOT_FOUND');
    expect(await inbox()).toHaveLength(3);
  });
});

// A response body read whole, whatever its type: a logo is an image.
const binary = (
  response: request.Response,
  callback: (error: Error | null, body: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  const stream = response as unknown as NodeJS.ReadableStream;
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  stream.on('end', () => callback(null, Buffer.concat(chunks)));
};

describe("an operated instance serves each application's organization logos (ADR-026)", () => {
  it('serves a logo by its id, whatever its application, and nothing else', async () => {
    const percy = await created('logo-percy');
    const bytes = Buffer.from('a stored logo');
    const id = `olg_${'a'.repeat(40)}`;
    await insert('organizations', { application_id: percy, id: 'org_logo_percy', name: 'Percy' });
    await insert('organization_logos', {
      application_id: percy,
      organization_id: 'org_logo_percy',
      id,
      content_type: 'image/webp',
      bytes,
    });
    // The public route names no application: the request runs in the instance's own.
    const served = await http()
      .get(`/v1/organization-logos/${id}`)
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.body).toEqual(bytes);
    // An id it was not given stays hidden: the presented policy opens that row only.
    await http()
      .get(`/v1/organization-logos/olg_${'b'.repeat(40)}`)
      .expect(404);
    expect(
      await rows(
        `select count(*)::int as count from organization_logos where application_id = $1`,
        [percy],
      ),
    ).toEqual([{ count: 1 }]);
  });
});

describe("an operated instance serves each application's account avatars (ADR-027)", () => {
  it('serves an avatar by its id, whatever its application, and nothing else', async () => {
    const percy = await created('avatar-percy');
    const bytes = Buffer.from('a stored avatar');
    const id = `avt_${'a'.repeat(40)}`;
    await insert('auth_users', { application_id: percy, id: 'usr_avatar_percy' });
    await insert('account_avatars', {
      application_id: percy,
      account_id: 'usr_avatar_percy',
      id,
      content_type: 'image/jpeg',
      bytes,
    });
    const served = await http()
      .get(`/v1/account-avatars/${id}`)
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(served.headers['content-type']).toBe('image/jpeg');
    expect(served.body).toEqual(bytes);
    await http()
      .get(`/v1/account-avatars/avt_${'b'.repeat(40)}`)
      .expect(404);
  });
});
