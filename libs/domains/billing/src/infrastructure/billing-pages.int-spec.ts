import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { expectListReadByPage, testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProviderConfiguration } from '../domain/provider-configuration.js';
import { PostgresProviderConfigurationRepository } from './postgres-provider-configuration.repository.js';
import { PostgresSalesStore } from './postgres-sales.store.js';

const now = new Date('2026-10-05T10:00:00.000Z');
// Like the API's database user in production: neither superuser nor BYPASSRLS.
const APP_ROLE = 'platform_rls_test';
const OTHER_APPLICATION = 'app_10000000000000000000000000';

// The paid subscriptions of an organization read page by page in their query (#415), against the
// whole list read by plain SQL, through a role row level security applies to.
describe('billing subscriptions read page by page', () => {
  const admin = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    { outsideAnyApplication: DEFAULT_APPLICATION_ID },
  );
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const sales = new PostgresSalesStore(db, { record: async () => undefined });
  const forgetOtherApplication = () =>
    admin.pool.query(`delete from applications where id = $1`, [OTHER_APPLICATION]);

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
  beforeEach(async () => {
    await truncateAllTables(admin.pool);
    await forgetOtherApplication();
    await admin.pool.query(
      `insert into applications (id, slug, name) values ($1, 'other', 'Other')`,
      [OTHER_APPLICATION],
    );
    await new PostgresProviderConfigurationRepository(db).activate(
      ProviderConfiguration.create({
        id: 'bpc_a',
        key: 'stripe-a',
        provider: 'stripe',
        externalAccountId: 'acct_a',
        accountName: null,
        livemode: false,
        apiSecret: 'ciphertext',
        webhookSecret: 'ciphertext',
        webhookEndpointId: null,
        webhookUrl: null,
        now,
      }),
      now,
    );
    // Eleven subscriptions, each with its paid checkout, in two organizations of this
    // application and one of another. Three share each millisecond, two of them to the
    // microsecond, and ids run against time: the order rests on both.
    for (const [organizationId, tag, application] of [
      ['org_a', 'a', DEFAULT_APPLICATION_ID],
      ['org_b', 'b', DEFAULT_APPLICATION_ID],
      ['org_x', 'x', OTHER_APPLICATION],
    ]) {
      // oxlint-disable no-await-in-loop -- fixtures, one organization at a time
      await admin.pool.query(
        `insert into billing_checkouts (id, organization_id, provider_configuration_id, account_id,
           mode, catalog_price_id, product_revision_id, product_name, external_price_id, amount,
           currency, quantity, status, created_at, updated_at, application_id)
         select 'chk_' || $1 || '_' || g, $2, 'bpc_a', 'usr_ada', 'subscription', 'prc_pro', 'prv_pro_1',
                'Pro', 'price_pro', 2900, 'EUR', 1, 'PAID', now(), now(), $3
         from generate_series(0, 10) g`,
        [tag, organizationId, application],
      );
      await admin.pool.query(
        `insert into billing_subscriptions (id, organization_id, checkout_id, provider_configuration_id,
           external_subscription_id, status, current_period_start, current_period_end,
           cancel_at_period_end, created_at, updated_at, application_id)
         select 'bsb_' || $1 || '_' || lpad((99 - g)::text, 2, '0'), $2, 'chk_' || $1 || '_' || g, 'bpc_a',
                'sub_' || $1 || '_' || g, 'ACTIVE', now(), now(), false,
                ('2026-10-01T08:00:00Z'::timestamptz + (g / 3) * interval '1 millisecond'
                  + case when g % 3 = 0 then interval '0' else interval '500 microseconds' end),
                now(), $3
         from generate_series(0, 10) g`,
        [tag, organizationId, application],
      );
      // oxlint-enable no-await-in-loop
    }
  });
  afterAll(async () => {
    await truncateAllTables(admin.pool);
    await forgetOtherApplication();
    await restrictedPool.end();
    await admin.pool.end();
  });

  it('reads the paid subscriptions of an organization, oldest first', async () => {
    const expected = (
      await admin.pool.query<{ id: string }>(
        `select id from billing_subscriptions where organization_id = 'org_a' order by created_at, id`,
      )
    ).rows.map((row) => row.id);
    expect(expected).toHaveLength(11);
    // The whole list was ordered by age only: the page order agrees with it, and settles with
    // the id what it left open.
    const whole = await sales.forOrganization('org_a', (organization) =>
      organization.listSubscriptions(),
    );
    expect(whole.map((subscription) => subscription.id).toSorted()).toEqual(expected.toSorted());
    const rank = new Map(expected.map((id, index) => [id, index]));
    for (const [index, subscription] of whole.entries()) {
      const previous = whole[index - 1];
      if (
        previous &&
        previous.toState().createdAt.getTime() !== subscription.toState().createdAt.getTime()
      ) {
        expect(rank.get(previous.id)).toBeLessThan(rank.get(subscription.id) as number);
      }
    }
    await expectListReadByPage({
      read: (request) =>
        sales.forOrganization('org_a', (organization) => organization.subscriptionsPage(request)),
      idOf: (subscription) => subscription.id,
      expected,
      remove: async (id) => {
        await admin.pool.query(`delete from billing_subscriptions where id = $1`, [id]);
      },
    });
    const all = await sales.forOrganization('org_a', (organization) =>
      organization.subscriptionsPage({ limit: 100 }),
    );
    expect(all.every((row) => row.item.toState().organizationId === 'org_a')).toBe(true);
    await expect(
      sales.forOrganization('org_x', (organization) =>
        organization.subscriptionsPage({ limit: 100 }),
      ),
    ).resolves.toEqual([]);
  });
});
