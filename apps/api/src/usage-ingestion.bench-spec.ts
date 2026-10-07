import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { loadApiConfig } from '@pilo-platform/config';
import { clearJobs, testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { createApp } from './app.js';

// Ingestion throughput of usage events (docs/USAGE.md → Débit). Not a CI test and not a
// contract: `pnpm bench:usage` measures where the per-organization serialization starts to
// cost, on the API in process and the disposable PostgreSQL of the integration tests.
const ADMIN_SECRET = 'benchmark-admin-secret-0123456789abcdef';
const admin = { authorization: `Bearer ${ADMIN_SECRET}` };
// The API's pool (10 by default, like DATABASE_POOL_MAX); BENCHMARK_POOL_MAX changes it.
const POOL_MAX = Number(process.env['BENCHMARK_POOL_MAX'] ?? 10);
const SCENARIOS = [
  { organizations: 1, events: 10 },
  { organizations: 1, events: 50 },
  { organizations: 1, events: 100 },
  { organizations: 10, events: 10 },
];

function percentile(sorted: number[], ratio: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil(ratio * sorted.length) - 1)]!;
}

describe('usage ingestion benchmark', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiKey: string;
  const pool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
  // A real listening server: concurrent requests share it, like production traffic.
  const http = () => request(baseUrl);
  const runtime = () => ({ authorization: `Bearer ${apiKey}` });

  // A person and as many organizations as the largest scenario needs.
  const organizations = async (count: number): Promise<string[]> => {
    const email = 'bench@example.com';
    await http()
      .post('/v1/auth/sign-up')
      .set({ ...runtime(), 'x-client-ip': '203.0.113.50' })
      .send({ email, password: 'correct-horse-battery', firstName: 'Bench', locale: 'en' })
      .expect(202);
    const { rows } = await pool.query(
      `select data->'variables'->>'code' as code from pgboss.job
       where data->>'type' = 'email_verification_code' and data->>'to' = $1`,
      [email],
    );
    const verified = await http()
      .post('/v1/auth/sign-up/verify')
      .set({ ...runtime(), 'x-client-ip': '203.0.113.50' })
      .send({ email, code: rows[0].code })
      .expect(200);
    const person = { ...runtime(), 'x-session-token': verified.body.session.token };
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
      // oxlint-disable-next-line no-await-in-loop
      const created = await http()
        .post('/v1/organizations')
        .set(person)
        .send({ name: `Bench ${index}` })
        .expect(201);
      ids.push(created.body.id);
    }
    return ids;
  };

  beforeAll(async () => {
    app = await createApp(
      loadApiConfig({
        NODE_ENV: 'test',
        DATABASE_URL: testDatabaseUrl(),
        DATABASE_POOL_MAX: String(POOL_MAX),
        ADMIN_SECRET,
        AUTH_SECRET: 'benchmark-auth-secret-0123456789abcdef',
        ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
        LOG_LEVEL: 'fatal',
      }),
      loadAdminTrustPolicy(),
    );
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    await truncateAllTables(pool);
    await clearJobs(pool);
    const key = await http()
      .post('/v1/admin/api-keys')
      .set(admin)
      .send({
        name: 'Bench',
        scopes: ['users.act', 'usage.write', 'usage.read', 'billing.read'],
      });
    apiKey = key.body.secret;
    // Every event goes through the catalog (renewal, default offer) and the credits lock.
    await http()
      .post('/v1/admin/catalog/groups')
      .set(admin)
      .send({ key: 'main', name: 'Main', selection: 'SINGLE' });
    await http()
      .post('/v1/admin/catalog/offers')
      .set(admin)
      .send({
        key: 'FREE',
        kind: 'plan',
        name: 'Free',
        groupKey: 'main',
        allocations: [
          { unit: 'credits', amount: 1000, cadence: 'month', expiration: 'end_of_period' },
        ],
      });
    const price = await http()
      .post('/v1/admin/catalog/offers/FREE/prices')
      .set(admin)
      .send({ type: 'recurring', amount: 0, currency: 'EUR', interval: 'month' });
    await http()
      .patch('/v1/admin/catalog/groups/main')
      .set(admin)
      .send({ defaultOffer: { offerKey: 'FREE', priceId: price.body.id } });
    await http()
      .post('/v1/admin/usage/meters')
      .set(admin)
      .send({ key: 'llm.tokens', unit: 'token' });
    await http()
      .post('/v1/admin/usage/sources')
      .set(admin)
      .send({ key: 'core', displayName: 'Core' });
    await http().put(`/v1/admin/usage/sources/core/credentials/${key.body.id}`).set(admin);
    await http()
      .post('/v1/admin/usage/pricing-versions')
      .set(admin)
      .send({ rules: [{ meter: 'llm.tokens', dimensions: {}, rate: 0.001 }] });
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('measures concurrent events per organization', async () => {
    const orgs = await organizations(
      Math.max(...SCENARIOS.map((scenario) => scenario.organizations)),
    );
    const results = [];
    for (const [index, scenario] of SCENARIOS.entries()) {
      const latencies: number[] = [];
      const started = performance.now();
      // oxlint-disable-next-line no-await-in-loop
      const statuses = await Promise.all(
        orgs.slice(0, scenario.organizations).flatMap((organizationId) =>
          Array.from({ length: scenario.events }, async (_, event) => {
            const sent = performance.now();
            const response = await http()
              .post('/v1/usage-events')
              .set(runtime())
              .send({
                id: `s${index}-${organizationId}-${event}`,
                organizationId,
                occurredAt: new Date().toISOString(),
                items: [{ meter: 'llm.tokens', quantity: 1000 }],
              });
            latencies.push(performance.now() - sent);
            return response.status;
          }),
        ),
      );
      const elapsed = performance.now() - started;
      expect(statuses.every((status) => status === 201)).toBe(true);
      const sorted = latencies.toSorted((a, b) => a - b);
      results.push({
        organizations: scenario.organizations,
        'events/org': scenario.events,
        total: statuses.length,
        'wall ms': Math.round(elapsed),
        'events/s': Math.round((statuses.length / elapsed) * 1000),
        'p50 ms': Math.round(percentile(sorted, 0.5)),
        'p95 ms': Math.round(percentile(sorted, 0.95)),
      });
    }
    // oxlint-disable-next-line no-console
    console.log(`API database pool: ${POOL_MAX} connections`);
    // oxlint-disable-next-line no-console
    console.table(results);
  });
});
