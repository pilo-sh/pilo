import { createDatabaseConnection } from '@pilo-platform/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProviderConfiguration } from '../domain/provider-configuration.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import { PostgresProviderConfigurationRepository } from './postgres-provider-configuration.repository.js';
import { PostgresWebhookEventRepository } from './postgres-webhook-event.repository.js';

const now = new Date('2026-10-05T10:00:00.000Z');
// Like the API's database user in production: neither superuser nor BYPASSRLS.
const APP_ROLE = 'platform_rls_test';
const configuration = (id: string) =>
  ProviderConfiguration.create({
    id,
    key: id.replace('bpc_', 'stripe-'),
    provider: 'stripe',
    externalAccountId: `acct_${id}`,
    apiSecret: 'ciphertext',
    webhookSecret: 'ciphertext',
    now,
  });

describe('billing persistence', () => {
  const admin = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 4 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const configurations = new PostgresProviderConfigurationRepository(db);
  const events = new PostgresWebhookEventRepository(db);

  beforeAll(async () => {
    await admin.pool.query(`
      do $$ begin
        if not exists (select from pg_roles where rolname = '${APP_ROLE}') then
          create role ${APP_ROLE} nologin nosuperuser nobypassrls;
        end if;
      end $$;
      grant usage on schema public to ${APP_ROLE};
      grant select, insert, update, delete on all tables in schema public to ${APP_ROLE};
    `);
  });
  beforeEach(() => truncateAllTables(admin.pool));
  afterAll(async () => {
    await restrictedPool.end();
    await admin.pool.end();
  });

  it('keeps one active provider configuration, whatever the application does', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    await configurations.activate(configuration('bpc_b'), now);
    expect((await configurations.active())?.id).toBe('bpc_b');
    expect((await configurations.findById('bpc_a'))?.toState()).toMatchObject({
      active: false,
      deactivatedAt: now,
    });
    await expect(
      admin.pool.query(`update billing_provider_configurations set active = true`),
    ).rejects.toThrow('billing_provider_configurations_one_active');
  });

  it('stores each provider event once, even under concurrency', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    const receive = (id: string) =>
      events.insert(
        WebhookEvent.receive({
          id,
          providerConfigurationId: 'bpc_a',
          externalEventId: 'evt_1',
          type: 'checkout.session.completed',
          externalObjectId: 'cs_1',
          now,
        }),
      );
    const results = await Promise.all(['bwe_1', 'bwe_2', 'bwe_3', 'bwe_4'].map(receive));
    expect(results.filter((result) => result === 'saved')).toHaveLength(1);
    const [stored] = await events.list({ limit: 10 });
    stored!.ignored(now);
    await events.save(stored!);
    expect(await events.list({ status: 'IGNORED', limit: 10 })).toHaveLength(1);
  });

  it('isolates billing customers per organization', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    await admin.pool.query(
      `insert into billing_customers (id, organization_id, provider_configuration_id, external_customer_id, created_at)
       values ('bcu_1', 'org_a', 'bpc_a', 'cus_1', now())`,
    );
    const { rows } = await restrictedPool.query('select id from billing_customers');
    expect(rows).toEqual([]);
    await expect(
      admin.pool.query(
        `insert into billing_customers (id, organization_id, provider_configuration_id, external_customer_id, created_at)
         values ('bcu_2', 'org_a', 'bpc_a', 'cus_2', now())`,
      ),
    ).rejects.toThrow('billing_customers_organization_configuration_unique');
  });
});
