import 'reflect-metadata';
import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';
import { Pool } from 'pg';
import request from 'supertest';
import { loadApiConfig } from '@pilo/config';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdminTrustPolicy } from './api.types.js';
import { createApp } from './app.js';

// The admin API as an OAuth resource server (ADR-013), end to end: an instance without
// ADMIN_SECRET, administered with tokens of a test issuer whose keys a local server publishes.
const INSTANCE_ID = 'ins_admin_auth';
const ISSUER = 'https://issuer.test/platform';
const AUDIENCE_PREFIX = 'urn:test:platform:instance:';

type SigningKey = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];

let app: INestApplication;
let jwksServer: Server;
let issuerKey: SigningKey;
let publicJwk: JWK;
const pool = new Pool({ connectionString: testDatabaseUrl(), max: 1 });

let attackerKey: SigningKey;
let attackerJwks: Server;
let attackerJwksHits = 0;
let attackerJwksUrl = '';

interface TokenOptions {
  audience?: string | string[];
  issuer?: string;
  issuedAt?: number;
  lifetime?: number;
  header?: Record<string, unknown>;
  claims?: Record<string, unknown>;
  key?: 'issuer' | 'attacker';
}

const now = () => Math.floor(Date.now() / 1000);
const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

// A delegated token of the trusted issuer for this instance, which each case alters.
const signToken = (scope: string, options: TokenOptions = {}) => {
  const issuedAt = options.issuedAt ?? now();
  return new SignJWT({
    sub: 'usr_1',
    client_id: 'console-bff',
    act: { sub: 'console-bff' },
    jti: `tok_${Math.random().toString(36).slice(2)}`,
    scope,
    ...options.claims,
  })
    .setProtectedHeader({ alg: 'ES256', typ: 'at+jwt', kid: 'key-1', ...options.header })
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? `${AUDIENCE_PREFIX}${INSTANCE_ID}`)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + (options.lifetime ?? 300))
    .sign(options.key === 'attacker' ? attackerKey : issuerKey);
};
const token = (scope: string, overrides: { audience?: string; issuer?: string } = {}) =>
  signToken(scope, overrides);
// Unsigned or HMAC-signed tokens, which jose would not produce.
const forged = (alg: 'none' | 'HS256') => {
  const input = `${base64url({ alg, typ: 'at+jwt', kid: 'key-1' })}.${base64url({
    sub: 'usr_1',
    client_id: 'console-bff',
    act: { sub: 'console-bff' },
    jti: 'tok_forged',
    scope: 'admin.api-keys.read',
    iss: ISSUER,
    aud: `${AUDIENCE_PREFIX}${INSTANCE_ID}`,
    iat: now(),
    exp: now() + 300,
  })}`;
  return alg === 'none'
    ? `${input}.`
    : `${input}.${createHmac('sha256', JSON.stringify(publicJwk)).update(input).digest('base64url')}`;
};
const bearer = (value: string) => ({ authorization: `Bearer ${value}` });
const http = () => request(app.getHttpServer());
// What the payment provider already sells, read with a token holding these scopes (#437).
const listProviderCatalog = (scope: string) =>
  token(scope).then((value) => http().get('/v1/admin/billing/provider-catalog').set(bearer(value)));

beforeAll(async () => {
  const keys = await generateKeyPair('ES256');
  issuerKey = keys.privateKey;
  publicJwk = { ...(await exportJWK(keys.publicKey)), kid: 'key-1', alg: 'ES256' };
  jwksServer = createServer((_request, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ keys: [publicJwk] }));
  });
  await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));
  // An attacker publishes its own key and counts who comes to fetch it.
  const attacker = await generateKeyPair('ES256');
  attackerKey = attacker.privateKey;
  const attackerJwk = { ...(await exportJWK(attacker.publicKey)), kid: 'key-1', alg: 'ES256' };
  attackerJwks = createServer((_request, response) => {
    attackerJwksHits += 1;
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ keys: [attackerJwk] }));
  });
  await new Promise<void>((resolve) => attackerJwks.listen(0, '127.0.0.1', resolve));
  attackerJwksUrl = `http://127.0.0.1:${(attackerJwks.address() as AddressInfo).port}/jwks.json`;

  // A test policy, given in code: a production image only trusts its shipped policy.
  const policy: AdminTrustPolicy = {
    issuer: ISSUER,
    jwksUri: `http://127.0.0.1:${(jwksServer.address() as AddressInfo).port}/jwks.json`,
    algorithms: ['ES256'],
    audiencePrefix: AUDIENCE_PREFIX,
    principalShapes: ['delegated'],
  };
  app = await createApp(
    loadApiConfig({
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl(),
      INSTANCE_ID,
      AUTH_SECRET: 'admin-auth-test-auth-secret-0123456789',
      ENCRYPTION_KEY: Buffer.alloc(32, 5).toString('base64'),
      LOG_LEVEL: 'fatal',
    }),
    policy,
  );
  await app.init();
  await truncateAllTables(pool);
});

afterAll(async () => {
  await app.close();
  await new Promise((resolve) => jwksServer.close(resolve));
  await new Promise((resolve) => attackerJwks.close(resolve));
  await pool.end();
});

describe('admin API with delegated tokens (ADR-013)', () => {
  it('serves an admin route to a token holding its scope', async () => {
    const created = await http()
      .post('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.manage admin.api-keys.grant.users.act')))
      .send({ name: 'Backend', scopes: ['users.act'] })
      .expect(201);
    expect(created.body.secret).toMatch(/^sk_/);

    const listed = await http()
      .get('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.read')))
      .expect(200);
    expect(listed.body.items).toHaveLength(1);
  });

  it('refuses a valid token without the route scope (403)', async () => {
    const response = await http()
      .get('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.manage admin.billing.read')))
      .expect(403);
    expect(response.body.code).toBe('INSUFFICIENT_SCOPE');

    // Reading billing does not configure it.
    await http()
      .put('/v1/admin/billing/settings')
      .set(bearer(await token('admin.billing.read')))
      .send({})
      .expect(403);
  });

  it('refuses tokens for another instance or of another issuer alike (401)', async () => {
    const otherInstance = await http()
      .get('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.read', { audience: `${AUDIENCE_PREFIX}ins_456` })))
      .expect(401);
    const otherIssuer = await http()
      .get('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.read', { issuer: 'https://other.test/platform' })))
      .expect(401);
    const missing = await http().get('/v1/admin/api-keys').expect(401);
    // The response never says which check failed.
    for (const response of [otherInstance, otherIssuer, missing]) {
      expect(response.body).toMatchObject({
        code: 'UNAUTHENTICATED',
        message: 'Missing or invalid credentials',
      });
    }
  });

  it('keeps the audiences apart: no runtime key on admin, no admin token on runtime', async () => {
    const { body } = await http()
      .post('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.manage admin.api-keys.grant.usage.write')))
      .send({ name: 'Runtime', scopes: ['usage.write'] })
      .expect(201);
    await http().get('/v1/admin/api-keys').set(bearer(body.secret)).expect(401);
    await http()
      .post('/v1/usage-events')
      .set(bearer(await token('admin.usage.manage')))
      .send({})
      .expect(401);
  });

  it('defines application data collections with admin.data.* only (ADR-014)', async () => {
    const definition = {
      owner: 'organization',
      policy: 'service',
      fields: { name: { type: 'string', maxLength: 50, indexed: true } },
    };
    await http()
      .put('/v1/admin/data/collections/notes')
      .set(bearer(await token('admin.data.read')))
      .send(definition)
      .expect(403);
    await http()
      .put('/v1/admin/data/collections/notes')
      .set(bearer(await token('admin.data.write')))
      .send(definition)
      .expect(201);
    // Writing does not read.
    await http()
      .get('/v1/admin/data/collections/notes')
      .set(bearer(await token('admin.data.write')))
      .expect(403);
    await http()
      .get('/v1/admin/data/collections')
      .set(bearer(await token('admin.data.read')))
      .expect(200);
  });

  it('accepts no admin secret when none is configured', async () => {
    await http()
      .get('/v1/admin/api-keys')
      .set(bearer('integration-test-admin-secret-0123456789'))
      .expect(401);
  });
});

// The negative security suite at the HTTP boundary (ADR-013 § 11): every case answers the same
// 401, which never says which check failed.
describe('negative security suite: admin authentication', () => {
  const READ = 'admin.api-keys.read';
  const cases: [string, () => Promise<string>][] = [
    ['a malformed token', async () => 'not-a-token'],
    ['another issuer', () => signToken(READ, { issuer: 'https://other.test/platform' })],
    ['another instance', () => signToken(READ, { audience: `${AUDIENCE_PREFIX}ins_456` })],
    ['an audience outside the policy', () => signToken(READ, { audience: INSTANCE_ID })],
    [
      'an audience list',
      () =>
        signToken(READ, {
          audience: [`${AUDIENCE_PREFIX}${INSTANCE_ID}`, `${AUDIENCE_PREFIX}ins_456`],
        }),
    ],
    ['an expired token', () => signToken(READ, { issuedAt: now() - 600, lifetime: 300 })],
    ['an iat in the future', () => signToken(READ, { issuedAt: now() + 300 })],
    ['a lifetime above the maximum', () => signToken(READ, { lifetime: 601 })],
    ['a wrong typ', () => signToken(READ, { header: { typ: 'JWT' } })],
    ['alg none', async () => forged('none')],
    ['a symmetric algorithm', async () => forged('HS256')],
    ['an unknown kid', () => signToken(READ, { header: { kid: 'key-2' } })],
    ['a bad signature', () => signToken(READ, { key: 'attacker' })],
    [
      'a key published at an attacker jku or x5u',
      () =>
        signToken(READ, {
          key: 'attacker',
          header: { jku: attackerJwksUrl, x5u: attackerJwksUrl },
        }),
    ],
    [
      'a machine principal',
      () => signToken(READ, { claims: { sub: 'console-bff', act: undefined } }),
    ],
    ['a person without actor', () => signToken(READ, { claims: { act: undefined } })],
    [
      'an actor other than the client',
      () => signToken(READ, { claims: { act: { sub: 'other' } } }),
    ],
    [
      'a chain of actors',
      () => signToken(READ, { claims: { act: { sub: 'console-bff', act: { sub: 'upstream' } } } }),
    ],
    ['no client_id', () => signToken(READ, { claims: { client_id: undefined } })],
    ['no jti', () => signToken(READ, { claims: { jti: undefined } })],
  ];

  it.each(cases)('refuses %s', async (_case, credential) => {
    const response = await http()
      .get('/v1/admin/api-keys')
      .set(bearer(await credential()))
      .expect(401);
    expect(response.body).toMatchObject({
      code: 'UNAUTHENTICATED',
      message: 'Missing or invalid credentials',
    });
  });

  it('never fetched the attacker key', () => {
    expect(attackerJwksHits).toBe(0);
  });

  it('refuses a session header on the admin API', async () => {
    // A real person's session is checked in app.int-spec (negative security suite); here, the
    // header alone or next to a runtime key never authenticates the admin audience.
    const { body } = await http()
      .post('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.manage admin.api-keys.grant.users.act')))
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
    const manage = bearer(await token('admin.api-keys.manage admin.api-keys.grant.catalog.read'));
    const { body } = await http()
      .post('/v1/admin/api-keys')
      .set(manage)
      .send({ name: 'Old', scopes: ['catalog.read'] });
    await http().delete(`/v1/admin/api-keys/${body.id}`).set(manage).expect(204);
    await http().get('/v1/catalog/products').set(bearer(body.secret)).expect(401);
  });
});

// Creating an API key is a durable delegation from a short STS authorization (ADR-013 § 4): the
// token must allow the operation and explicitly allow delegating each requested runtime scope.
const createKey = async (scope: string, scopes: string[]) =>
  http()
    .post('/v1/admin/api-keys')
    .set(bearer(await token(scope)))
    .send({ name: scopes.join(' '), scopes });

describe('API key delegation', () => {
  it('creates a key with the scopes the token may delegate', async () => {
    const created = await createKey('admin.api-keys.manage admin.api-keys.grant.usage.write', [
      'usage.write',
    ]);
    expect(created.status).toBe(201);
    expect(created.body.scopes).toEqual(['usage.write']);
  });

  it('refuses any scope beyond them, creating nothing', async () => {
    const before = await http()
      .get('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.read')))
      .expect(200);
    const refused = await createKey('admin.api-keys.manage admin.api-keys.grant.usage.write', [
      'usage.write',
      'billing.manage',
    ]);
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ code: 'INSUFFICIENT_SCOPE' });
    expect(refused.body.message).toContain('billing.manage');
    const after = await http()
      .get('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.read')))
      .expect(200);
    expect(after.body.items).toHaveLength(before.body.items.length);
  });

  it('requires the operation scope as well as the delegation scope', async () => {
    const refused = await createKey('admin.api-keys.grant.usage.write', ['usage.write']);
    expect(refused.status).toBe(403);
  });

  it('never infers write from read', async () => {
    const readOnly = 'admin.api-keys.manage admin.api-keys.grant.projects.read';
    expect((await createKey(readOnly, ['projects.read'])).status).toBe(201);
    expect((await createKey(readOnly, ['projects.write'])).status).toBe(403);
  });

  it('never treats a runtime scope in the token as a delegation', async () => {
    expect((await createKey('admin.api-keys.manage usage.write', ['usage.write'])).status).toBe(
      403,
    );
  });
});

// Waits for something done after the answer (counting authentication failures).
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

// A request whose credential is refused.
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

// The security audit log (ADR-013 § 10): attributed from the token, never storing it.
// Data scopes (ADR-014 § 5): delegated by grammar, granted only for the instance's usable
// collections, which the target decides and the issuer never asserts. Collection keys are unique to
// each test: the database is shared by this file's tests.
const defineCollection = async (key: string, changes: Record<string, unknown> = {}) =>
  http()
    .put(`/v1/admin/data/collections/${key}`)
    .set(bearer(await token('admin.data.write')))
    .send({
      owner: 'organization',
      policy: 'service',
      fields: { name: { type: 'string', maxLength: 50 } },
      ...changes,
    })
    .expect(201);
const delegating = (...scopes: string[]) =>
  ['admin.api-keys.manage', ...scopes.map((scope) => `admin.api-keys.grant.${scope}`)].join(' ');
const keyCount = async () =>
  (
    await http()
      .get('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.read')))
  ).body.items.length as number;

describe('API keys with application data scopes (ADR-014 § 5)', () => {
  it('grants the data scopes of a usable collection through their delegation scopes', async () => {
    await defineCollection('grant-notes');
    const created = await createKey(delegating('data.grant-notes.read', 'users.act'), [
      'data.grant-notes.read',
      'users.act',
    ]);
    expect(created.status).toBe(201);
    expect(created.body.scopes).toEqual(['data.grant-notes.read', 'users.act']);
  });

  it('refuses a data scope the token may not delegate, whatever the collection', async () => {
    await defineCollection('refused-notes');
    const before = await keyCount();
    for (const [scopes, requested] of [
      [delegating('data.refused-notes.read'), ['data.refused-notes.write']],
      ['admin.api-keys.manage data.refused-notes.read', ['data.refused-notes.read']],
      [delegating('data.refused-notes.read'), ['data.other.read']],
      ['admin.api-keys.manage', ['data.missing.read']],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop
      const refused = await createKey(scopes, [...requested]);
      expect(refused.status, requested.join()).toBe(403);
      expect(refused.body.code).toBe('INSUFFICIENT_SCOPE');
    }
    expect(await keyCount()).toBe(before);
  });

  it('refuses a delegable data scope of an unknown or deprecated collection, creating nothing', async () => {
    await defineCollection('old-notes', { deprecated: true });
    const before = await keyCount();
    for (const scope of ['data.missing.read', 'data.old-notes.read']) {
      // oxlint-disable-next-line no-await-in-loop
      const refused = await createKey(delegating(scope), [scope]);
      expect(refused.status, scope).toBe(400);
      expect(refused.body.code).toBe('INVALID_REQUEST');
    }
    expect((await createKey(delegating('data.Notes.read'), ['data.Notes.read'])).status).toBe(400);
    expect(await keyCount()).toBe(before);
  });

  it('never gives a key the scope of a collection defined after it', async () => {
    await defineCollection('first-notes');
    const created = await createKey(delegating('data.first-notes.read'), ['data.first-notes.read']);
    await defineCollection('later-notes');
    const keys = await http()
      .get('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.read')));
    expect(keys.body.items).toContainEqual(
      expect.objectContaining({ id: created.body.id, scopes: ['data.first-notes.read'] }),
    );
    // A new key can hold it now that the instance has the collection.
    expect(
      (await createKey(delegating('data.later-notes.write'), ['data.later-notes.write'])).status,
    ).toBe(201);
  });
});

describe('security audit log', () => {
  it('records a key creation as a delegation, attributed from the token', async () => {
    const credential = await token(
      'admin.api-keys.manage admin.api-keys.grant.usage.write admin.api-keys.grant.usage.read',
    );
    const created = await http()
      .post('/v1/admin/api-keys')
      .set({ ...bearer(credential), 'x-request-id': 'audit-create' })
      .send({ name: 'Worker', scopes: ['usage.write'], expiresAt: '2030-01-01T00:00:00.000Z' })
      .expect(201);
    const [event] = await eventsOf('audit-create');
    expect(event).toMatchObject({
      event: 'api_key.created',
      action: 'POST /v1/admin/api-keys',
      resource: '/v1/admin/api-keys',
      result: 'success',
      status: 201,
      credential: 'admin_token',
      issuer: ISSUER,
      subject: 'usr_1',
      client_id: 'console-bff',
      actor: 'console-bff',
      audience: `${AUDIENCE_PREFIX}${INSTANCE_ID}`,
      token_id: expect.stringMatching(/^tok_/),
      required_scope: 'admin.api-keys.manage',
      details: {
        requestedScopes: ['usage.write'],
        delegableScopes: ['usage.read', 'usage.write'],
        expiresAt: '2030-01-01T00:00:00.000Z',
        apiKeyId: created.body.id,
        grantedScopes: ['usage.write'],
      },
    });
    // Neither the admin token nor the new key's secret is stored.
    const stored = JSON.stringify(await eventsOf('audit-create'));
    expect(stored).not.toContain(credential);
    expect(stored).not.toContain(created.body.secret);
  });

  it('records a refused delegation and other admin operations, with their scope', async () => {
    await http()
      .post('/v1/admin/api-keys')
      .set({
        ...bearer(await token('admin.api-keys.manage admin.api-keys.grant.usage.write')),
        'x-request-id': 'audit-refused',
      })
      .send({ name: 'Too much', scopes: ['usage.write', 'billing.manage'] })
      .expect(403);
    expect(await eventsOf('audit-refused')).toMatchObject([
      {
        event: 'api_key.created',
        result: 'failure',
        status: 403,
        details: {
          requestedScopes: ['usage.write', 'billing.manage'],
          delegableScopes: ['usage.write'],
        },
      },
    ]);
    await http()
      .get('/v1/admin/api-keys')
      .set({ ...bearer(await token('admin.api-keys.read')), 'x-request-id': 'audit-list' })
      .expect(200);
    expect(await eventsOf('audit-list')).toMatchObject([
      {
        event: 'admin.operation',
        action: 'GET /v1/admin/api-keys',
        result: 'success',
        status: 200,
        required_scope: 'admin.api-keys.read',
        details: {},
      },
    ]);
  });

  it('records revocations', async () => {
    const manage = bearer(await token('admin.api-keys.manage admin.api-keys.grant.catalog.read'));
    const { body } = await http()
      .post('/v1/admin/api-keys')
      .set(manage)
      .send({ name: 'Short', scopes: ['catalog.read'] })
      .expect(201);
    await http()
      .delete(`/v1/admin/api-keys/${body.id}`)
      .set({ ...manage, 'x-request-id': 'audit-revoke' })
      .expect(204);
    expect(await eventsOf('audit-revoke')).toMatchObject([
      {
        event: 'api_key.revoked',
        action: 'DELETE /v1/admin/api-keys/:id',
        resource: `/v1/admin/api-keys/${body.id}`,
        status: 204,
        details: { apiKeyId: body.id },
      },
    ]);
  });

  it('is append only', async () => {
    await http()
      .get('/v1/admin/api-keys')
      .set({ ...bearer(await token('admin.api-keys.read')), 'x-request-id': 'audit-immutable' })
      .expect(200);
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
    // Counted after the answer: wait until each failure is counted before the next check.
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
      // Counted after the answer, at most 16 at once: wait for each one on a slow machine.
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

  it('records an authenticated admin refused for a missing scope, without running the route', async () => {
    const before = await http()
      .get('/v1/admin/billing/settings')
      .set(bearer(await token('admin.billing.read')))
      .expect(200);
    await http()
      .put('/v1/admin/billing/settings')
      .set({ ...bearer(await token('admin.billing.read')), 'x-request-id': 'audit-denied' })
      .send(before.body)
      .expect(403);
    expect(await eventsOf('audit-denied')).toMatchObject([
      {
        event: 'admin.access_denied',
        action: 'PUT /v1/admin/billing/settings',
        result: 'failure',
        status: 403,
        credential: 'admin_token',
        subject: 'usr_1',
        token_id: expect.stringMatching(/^tok_/),
        // The scope that would have authorized it, which the token lacked.
        required_scope: 'admin.billing.configure',
      },
    ]);
    const after = await http()
      .get('/v1/admin/billing/settings')
      .set(bearer(await token('admin.billing.read')))
      .expect(200);
    expect(after.body).toEqual(before.body);
  });

  it('requires the catalog scope beside the billing one to import a provider’s products (#437)', async () => {
    const selection = {
      products: [{ externalProductId: 'prod_pro', prices: [{ externalPriceId: 'price_1' }] }],
    };
    const importing = async (scope: string, requestId: string) =>
      http()
        .post('/v1/admin/billing/provider-catalog/import')
        .set({ ...bearer(await token(scope)), 'x-request-id': requestId })
        .send(selection);
    // An admin who may configure billing but not write the catalog creates no catalog entry
    // through billing; nor does one who may write the catalog but not configure billing.
    const billingOnly = await importing('admin.billing.configure', 'import-billing-only');
    expect([billingOnly.status, billingOnly.body.code]).toEqual([403, 'INSUFFICIENT_SCOPE']);
    const catalogOnly = await importing('admin.catalog.write', 'import-catalog-only');
    expect([catalogOnly.status, catalogOnly.body.code]).toEqual([403, 'INSUFFICIENT_SCOPE']);
    // Reading the catalog is not writing it; reading billing is not configuring it.
    for (const scope of [
      'admin.billing.configure admin.catalog.read',
      'admin.billing.read admin.catalog.write',
      'admin.billing.read admin.catalog.read',
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      expect((await importing(scope, 'import-half')).status).toBe(403);
    }
    // The refusal names the scope that was missing.
    expect(await eventsOf('import-billing-only')).toMatchObject([
      {
        event: 'admin.access_denied',
        action: 'POST /v1/admin/billing/provider-catalog/import',
        status: 403,
        required_scope: 'admin.catalog.write',
      },
    ]);
    expect(await eventsOf('import-catalog-only')).toMatchObject([
      { event: 'admin.access_denied', required_scope: 'admin.billing.configure' },
    ]);
    // Both: the route runs (and answers that no provider is connected here).
    const both = await importing('admin.catalog.write admin.billing.configure', 'import-both');
    expect([both.status, both.body.code]).toEqual([409, 'BILLING_NOT_CONFIGURED']);
    // Listing reads billing only, and nothing else opens it.
    expect((await listProviderCatalog('admin.billing.read')).status).toBe(409);
    expect((await listProviderCatalog('admin.catalog.read admin.catalog.write')).status).toBe(403);
    expect((await pool.query('select 1 from catalog_products')).rows).toEqual([]);
  });

  it('answers without waiting for an audit write blocked by a lock, and leaves no late row', async () => {
    const locker = await pool.connect();
    try {
      await locker.query('begin');
      await locker.query('lock table security_audit_events in access exclusive mode');
      const started = Date.now();
      await http()
        .get('/v1/admin/api-keys')
        .set({ ...bearer(await token('admin.api-keys.read')), 'x-request-id': 'audit-blocked' })
        .expect(200);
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
