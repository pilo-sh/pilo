import 'reflect-metadata';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';
import { Pool } from 'pg';
import request from 'supertest';
import { loadApiConfig } from '@pilo-platform/config';
import { testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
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

const token = (scope: string, overrides: { audience?: string; issuer?: string } = {}) => {
  const issuedAt = Math.floor(Date.now() / 1000);
  return new SignJWT({
    sub: 'usr_1',
    client_id: 'console-bff',
    act: { sub: 'console-bff' },
    jti: `tok_${Math.random().toString(36).slice(2)}`,
    scope,
  })
    .setProtectedHeader({ alg: 'ES256', typ: 'at+jwt', kid: 'key-1' })
    .setIssuer(overrides.issuer ?? ISSUER)
    .setAudience(overrides.audience ?? `${AUDIENCE_PREFIX}${INSTANCE_ID}`)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + 300)
    .sign(issuerKey);
};
const bearer = (value: string) => ({ authorization: `Bearer ${value}` });
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  const keys = await generateKeyPair('ES256');
  issuerKey = keys.privateKey;
  publicJwk = { ...(await exportJWK(keys.publicKey)), kid: 'key-1', alg: 'ES256' };
  jwksServer = createServer((_request, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ keys: [publicJwk] }));
  });
  await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));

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
  await pool.end();
});

describe('admin API with delegated tokens (ADR-013)', () => {
  it('serves an admin route to a token holding its scope', async () => {
    const created = await http()
      .post('/v1/admin/api-keys')
      .set(bearer(await token('admin.api-keys.manage')))
      .send({ name: 'Backend' })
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
      .set(bearer(await token('admin.api-keys.manage')))
      .send({ name: 'Runtime' })
      .expect(201);
    await http().get('/v1/admin/api-keys').set(bearer(body.secret)).expect(401);
    await http()
      .post('/v1/usage-events')
      .set(bearer(await token('admin.usage.manage')))
      .send({})
      .expect(401);
  });

  it('accepts no admin secret when none is configured', async () => {
    await http()
      .get('/v1/admin/api-keys')
      .set(bearer('integration-test-admin-secret-0123456789'))
      .expect(401);
  });
});
