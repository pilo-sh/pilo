import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { loadApiConfig } from '@pilo/config';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';

// The admin API's bearer credentials, end to end: admin API keys and the admin secret open it
// (console sessions: admin-session.int-spec), and nothing else does, a signed JWT included. The
// security audit log is checked here on the admin secret.
const INSTANCE_ID = 'ins_admin_auth';
const ADMIN_SECRET = 'admin-auth-test-admin-secret-0123456789';
const env = {
  NODE_ENV: 'test',
  DATABASE_URL: testDatabaseUrl(),
  INSTANCE_ID,
  AUTH_SECRET: 'admin-auth-test-auth-secret-0123456789',
  ENCRYPTION_KEY: Buffer.alloc(32, 5).toString('base64'),
  LOG_LEVEL: 'fatal',
};

let app: INestApplication;
let withoutSecret: INestApplication;
const pool = new Pool({ connectionString: testDatabaseUrl(), max: 1 });

const bearer = (value: string) => ({ authorization: `Bearer ${value}` });
const admin = bearer(ADMIN_SECRET);
const http = () => request(app.getHttpServer());
const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);

beforeAll(async () => {
  app = await createApp(loadApiConfig({ ...env, ADMIN_SECRET }));
  await app.init();
  withoutSecret = await createApp(loadApiConfig(env));
  await withoutSecret.init();
  await truncateAllTables(pool);
});

afterAll(async () => {
  await app.close();
  await withoutSecret.close();
  await pool.end();
});

const eventually = async <T>(read: () => Promise<T>, done: (value: T) => boolean) => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    // oxlint-disable-next-line no-await-in-loop
    const value = await read();
    if (done(value)) {
      return value;
    }
    // oxlint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('the expected state was not reached');
};

const failAuthentication = async (attempt: number) =>
  http()
    .get('/v1/admin/api-keys')
    .set(bearer(`wrong-${attempt}`))
    .expect(401);

// The audit events of one request.
const eventsOf = async (requestId: string) =>
  (
    await pool.query<Record<string, unknown>>(
      'select * from security_audit_events where request_id = $1 order by occurred_at',
      [requestId],
    )
  ).rows;

describe('admin API bearer credentials', () => {
  it('serves an admin route to the admin secret', async () => {
    await http().get('/v1/admin/api-keys').set(admin).expect(200);
  });

  it('accepts no admin secret when none is configured', async () => {
    await request(withoutSecret.getHttpServer()).get('/v1/admin/api-keys').set(admin).expect(401);
  });

  // No issuer is trusted for admin tokens (#562): a well-formed JWT naming this instance, of any
  // issuer, is an unknown credential like any other.
  it('refuses a JWT whatever it claims', async () => {
    const claims = {
      iss: 'https://auth.pilo.sh/platform',
      aud: `urn:pilo:platform:instance:${INSTANCE_ID}`,
      sub: 'usr_1',
      client_id: 'console-bff',
      act: { sub: 'console-bff' },
      jti: 'tok_any',
      scope: 'admin.api-keys.read',
      iat: now(),
      exp: now() + 300,
    };
    const jwt = `${base64url({ alg: 'ES256', typ: 'at+jwt', kid: 'key-1' })}.${base64url(claims)}.${Buffer.alloc(64).toString('base64url')}`;
    const response = await http().get('/v1/admin/api-keys').set(bearer(jwt)).expect(401);
    expect(response.body).toMatchObject({
      code: 'UNAUTHENTICATED',
      message: 'Missing or invalid credentials',
    });
  });

  it('keeps the audiences apart: no runtime key on admin, no admin secret on runtime', async () => {
    const { body } = await http()
      .post('/v1/admin/api-keys')
      .set(admin)
      .send({ name: 'Runtime', scopes: ['usage.write'] })
      .expect(201);
    await http().get('/v1/admin/api-keys').set(bearer(body.secret)).expect(401);
    await http().post('/v1/usage-events').set(admin).send({}).expect(401);
  });

  it('refuses a session header on the admin API', async () => {
    // A real person's session is checked in app.int-spec (negative security suite); here, the
    // header alone or next to a runtime key never authenticates the admin audience.
    const { body } = await http()
      .post('/v1/admin/api-keys')
      .set(admin)
      .send({ name: 'Sessions', scopes: ['users.act'] })
      .expect(201);
    const session = { 'x-session-token': 'any-session-token' };
    await http().get('/v1/admin/api-keys').set(session).expect(401);
    await http()
      .get('/v1/admin/api-keys')
      .set({ ...bearer(body.secret), ...session })
      .expect(401);
  });

  it('refuses a revoked runtime key on the runtime API', async () => {
    const { body } = await http()
      .post('/v1/admin/api-keys')
      .set(admin)
      .send({ name: 'Old', scopes: ['catalog.read'] });
    await http().delete(`/v1/admin/api-keys/${body.id}`).set(admin).expect(204);
    await http().get('/v1/catalog/products').set(bearer(body.secret)).expect(401);
  });
});

describe('security audit log', () => {
  it('records a key creation attributed to the admin secret, never storing it', async () => {
    await http()
      .post('/v1/admin/api-keys')
      .set({ ...admin, 'x-request-id': 'audit-create' })
      .send({ name: 'Worker', scopes: ['usage.write'] })
      .expect(201);
    const [event] = await eventsOf('audit-create');
    expect(event).toMatchObject({
      event: 'api_key.created',
      action: 'POST /v1/admin/api-keys',
      result: 'success',
      status: 201,
      credential: 'admin_secret',
    });
    expect(JSON.stringify(event)).not.toContain(ADMIN_SECRET);
  });

  it('is append only', async () => {
    await http()
      .get('/v1/admin/api-keys')
      .set({ ...admin, 'x-request-id': 'audit-immutable' })
      .expect(200);
    await http()
      .post('/v1/admin/api-keys')
      .set({ ...admin, 'x-request-id': 'audit-immutable' })
      .send({ name: 'Immutable', scopes: ['usage.read'] })
      .expect(201);
    await eventually(
      () => eventsOf('audit-immutable'),
      (events) => events.length > 0,
    );
    await expect(
      pool.query(
        `update security_audit_events set subject = 'someone' where request_id = 'audit-immutable'`,
      ),
    ).rejects.toThrow(/append only/);
    await expect(
      pool.query(`delete from security_audit_events where request_id = 'audit-immutable'`),
    ).rejects.toThrow(/append only/);
  });

  it('records failures of the calling service beyond the threshold, once per window, counted once', async () => {
    const count = async () =>
      Number(
        (
          await pool.query<{ count: string }>(
            `select count(*) from security_audit_events where event = 'authentication.failures_exceeded'`,
          )
        ).rows[0]?.count,
      );
    // A fresh window: the suites above already failed authentication from this address.
    await pool.query('delete from rate_limit_counters');
    const before = await count();
    const counted = async () =>
      Number(
        (
          await pool.query<{ hits: number }>(
            `select coalesce(sum(hits), 0)::int as hits from rate_limit_counters where key like 'authentication-failures:caller:%'`,
          )
        ).rows[0]?.hits,
      );
    for (let attempt = 0; attempt < 20; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await failAuthentication(attempt);
      // Counted after the answer, at most 16 at once: wait for each one on a slow machine.
      // oxlint-disable-next-line no-await-in-loop
      await eventually(counted, (hits) => hits === attempt + 1);
    }
    await eventually(counted, (hits) => hits === 20);
    // At the threshold, nothing yet: each failure counted once (the guard's 401 is not counted twice).
    expect((await count()) - before).toBe(0);
    for (let attempt = 20; attempt < 50; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await failAuthentication(attempt);
      // oxlint-disable-next-line no-await-in-loop
      await eventually(counted, (hits) => hits === attempt + 1);
    }
    await eventually(counted, (hits) => hits === 50);
    await eventually(count, (total) => total - before === 1);
    expect((await count()) - before).toBe(1);
    const [event] = (
      await pool.query<Record<string, unknown>>(
        `select * from security_audit_events where event = 'authentication.failures_exceeded' order by occurred_at desc limit 1`,
      )
    ).rows;
    expect(event).toMatchObject({
      result: 'failure',
      status: 401,
      credential: null,
      details: { kind: 'caller', threshold: 20, windowSeconds: 600, address: expect.any(String) },
    });
    expect(JSON.stringify(event)).not.toContain('wrong-');
  });

  it('answers without waiting for an audit write blocked by a lock, and leaves no late row', async () => {
    const locker = await pool.connect();
    try {
      await locker.query('begin');
      await locker.query('lock table security_audit_events in access exclusive mode');
      const started = Date.now();
      await http()
        .post('/v1/admin/api-keys')
        .set({ ...admin, 'x-request-id': 'audit-blocked' })
        .send({ name: 'Blocked', scopes: ['usage.read'] })
        .expect(201);
      // lock_timeout (1 s) ends the write well before the caller's own bound (3 s).
      expect(Date.now() - started).toBeLessThan(2500);
    } finally {
      await locker.query('rollback');
      locker.release();
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(await eventsOf('audit-blocked')).toEqual([]);
  });
});
