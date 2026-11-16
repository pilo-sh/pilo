import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { IssueSetupToken } from '@pilo-platform/admins';
import { loadApiConfig } from '@pilo-platform/config';
import { testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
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

const issueSetupToken = () => app.get(IssueSetupToken).execute();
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

    const created = await http()
      .post('/v1/admin/setup')
      .set(onConsole())
      .send({ ...OWNER, token })
      .expect(201);
    expect(created.body).toMatchObject({
      admin: { id: expect.stringMatching(/^adm_/), email: 'owner@example.test', role: 'owner' },
      csrfToken: expect.any(String),
      expiresAt: expect.any(String),
    });
    const cookie = setCookieOf(created)!;
    for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Expires=']) {
      expect(cookie).toContain(attribute);
    }
    expect(cookie).not.toMatch(/Domain=/i);
    owner = sessionOf(created);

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
    expect(session.body).toMatchObject({
      admin: { email: 'owner@example.test', name: 'Ada Owner', role: 'owner' },
      csrfToken: owner.csrfToken,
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
    expect(signedIn.body.admin.role).toBe('owner');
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
