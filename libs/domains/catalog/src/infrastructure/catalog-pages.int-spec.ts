import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { expectListReadByPage, testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProductRevision } from '../domain/product-revision.js';
import { Product } from '../domain/product.js';
import { Price } from '../domain/price.js';
import { PostgresCommerceStore } from './postgres-commerce.store.js';
import { PostgresProductRepository } from './postgres-product.repository.js';
import { PostgresPriceRepository } from './postgres-price.repository.js';

const now = new Date('2026-10-05T10:00:00.000Z');
// Like the API's database user in production: neither superuser nor BYPASSRLS.
const APP_ROLE = 'platform_rls_test';
const OTHER_APPLICATION = 'app_10000000000000000000000000';
// The three places every list below has rows in, at the same instants: two organizations of this
// application, and one of another application.
const PLACES = [
  { organizationId: 'org_a', tag: 'a', application: DEFAULT_APPLICATION_ID },
  { organizationId: 'org_b', tag: 'b', application: DEFAULT_APPLICATION_ID },
  { organizationId: 'org_x', tag: 'x', application: OTHER_APPLICATION },
];
// Three rows share each millisecond, two of them to the microsecond, so the order rests on the
// id; ids run against time, so it never rests on them alone.
const INSTANT = `('2026-10-01T08:00:00Z'::timestamptz + (g / 3) * interval '1 millisecond'
  + case when g % 3 = 0 then interval '0' else interval '500 microseconds' end)`;
const ID = (prefix: string) => `'${prefix}_' || $1 || '_' || lpad((99 - g)::text, 2, '0')`;

// The runtime lists of an organization's commerce read page by page in their query (#415),
// against the whole list read by plain SQL, through a role row level security applies to.
describe('commerce lists read page by page', () => {
  const admin = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 4 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const store = new PostgresCommerceStore(db, { record: async () => undefined });

  const idsOf = async (query: string, values: unknown[] = []) =>
    (await admin.pool.query<{ id: string }>(query, values)).rows.map((row) => row.id);
  const remove = (table: string) => async (id: string) => {
    await admin.pool.query(`delete from ${table} where id = $1`, [id]);
  };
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
    // What a subscription and a purchase are of.
    const product = Product.create({
      id: 'prd_pro',
      key: 'PRO',
      name: 'Pro',
      kind: 'plan',
      groupId: null,
      now,
    });
    const revision = ProductRevision.create({
      id: 'prv_pro_1',
      productId: product.id,
      number: 1,
      entitlements: [],
      allocations: [],
      knownTypes: new Map(),
      now,
    });
    await new PostgresProductRepository(db).insert(product, revision);
    await new PostgresPriceRepository(db).insert(
      Price.create({
        id: 'prc_pro',
        productId: product.id,
        marketId: null,
        type: 'recurring',
        amount: 2900,
        currency: 'EUR',
        interval: 'month',
        now,
      }),
    );
  });
  afterAll(async () => {
    await truncateAllTables(admin.pool);
    await forgetOtherApplication();
    await restrictedPool.end();
    await admin.pool.end();
  });

  it('reads the purchases of an organization, oldest first', async () => {
    for (const place of PLACES) {
      // oxlint-disable-next-line no-await-in-loop -- fixtures, one place at a time
      await admin.pool.query(
        `insert into purchases (id, organization_id, product_id, revision_id, price_id, quantity, status, purchased_at, created_at, updated_at, application_id)
         select ${ID('pur')}, $2, 'prd_pro', 'prv_pro_1', 'prc_pro', 1,
                case when g % 5 = 4 then 'refunded' else 'completed' end, now(), ${INSTANT}, now(), $3
         from generate_series(0, 11) g`,
        [place.tag, place.organizationId, place.application],
      );
    }
    const expected = await idsOf(
      `select id from purchases where organization_id = 'org_a' order by created_at, id`,
    );
    expect(expected).toHaveLength(12);
    // The order the whole list always had.
    await expect(
      store.forOrganization('org_a', async (commerce) =>
        (await commerce.purchases()).map((purchase) => purchase.id),
      ),
    ).resolves.toEqual(expected);
    await expectListReadByPage({
      read: (request) =>
        store.forOrganization('org_a', (commerce) => commerce.purchasesPage(request)),
      idOf: (purchase) => purchase.id,
      expected,
      remove: remove('purchases'),
    });
    await expect(
      store.forOrganization('org_x', (commerce) => commerce.purchasesPage({ limit: 100 })),
    ).resolves.toEqual([]);
  });

  it('reads the live subscriptions of an organization, oldest first', async () => {
    for (const place of PLACES) {
      // oxlint-disable-next-line no-await-in-loop -- fixtures, one place at a time
      await admin.pool.query(
        `insert into subscriptions (id, organization_id, product_id, revision_id, price_id, quantity, status, started_at, billing_anchor, current_period_start, current_period_end, allocated_until, created_at, updated_at, application_id)
         select ${ID('sub')}, $2, 'prd_pro', 'prv_pro_1', 'prc_pro', 1,
                case when g % 4 = 3 then 'ended' when g % 4 = 2 then 'canceled' else 'active' end,
                now(), now(), now(), now() + interval '30 days', now(), ${INSTANT}, now(), $3
         from generate_series(0, 11) g`,
        [place.tag, place.organizationId, place.application],
      );
    }
    const expected = await idsOf(
      `select id from subscriptions where organization_id = 'org_a' and status <> 'ended' order by created_at, id`,
    );
    expect(expected).toHaveLength(9);
    // What the whole list answered: the subscriptions that are live, in the same order.
    await expect(
      store.forOrganization('org_a', async (commerce) =>
        (await commerce.subscriptions())
          .filter((subscription) => subscription.isLive)
          .map((subscription) => subscription.id),
      ),
    ).resolves.toEqual(expected);
    await expectListReadByPage({
      read: (request) =>
        store.forOrganization('org_a', (commerce) => commerce.liveSubscriptionsPage(request)),
      idOf: (subscription) => subscription.id,
      expected,
      remove: async (id) => {
        // Ended, as a subscription leaves this list.
        await admin.pool.query(`update subscriptions set status = 'ended' where id = $1`, [id]);
      },
    });
    await expect(
      store.forOrganization('org_x', (commerce) => commerce.liveSubscriptionsPage({ limit: 100 })),
    ).resolves.toEqual([]);
  });

  it('reads the allocations in force, by period then by age', async () => {
    for (const place of PLACES) {
      // oxlint-disable-next-line no-await-in-loop -- fixtures, one place at a time
      await admin.pool.query(
        // Periods start on one of three days; within a period the allocations are created at
        // shared instants. Some periods are over, some have not started, some grants expired.
        `insert into catalog_allocations (id, organization_id, unit, amount, reason, period_start, period_end, expires_at, created_at, application_id)
         select ${ID('alc')}, $2, 'credits', 100, 'subscription_period',
                $4::timestamptz - (g % 3) * interval '1 day' + case when g = 13 then interval '9 days' else interval '0' end,
                case when g = 14 then $4::timestamptz when g % 5 = 0 then null else $4::timestamptz + interval '20 days' end,
                case when g = 15 then $4::timestamptz when g % 2 = 0 then null else $4::timestamptz + interval '20 days' end,
                ${INSTANT}, $3
         from generate_series(0, 15) g`,
        [place.tag, place.organizationId, place.application, now],
      );
    }
    const inForce = `period_start <= $1 and (period_end is null or period_end > $1) and (expires_at is null or expires_at > $1)`;
    const expected = await idsOf(
      `select id from catalog_allocations where organization_id = 'org_a' and ${inForce}
       order by period_start, created_at, id`,
      [now],
    );
    // Not yet started, over at this very instant, expired at this very instant: left out.
    expect(expected).toHaveLength(13);
    // The whole list was ordered by period then by age only: the page order agrees with it, and
    // settles with the id what it left open.
    const whole = await store.forOrganization('org_a', async (commerce) =>
      (await commerce.allAllocations()).filter(
        (allocation) =>
          allocation.periodStart <= now &&
          (allocation.periodEnd === null || allocation.periodEnd > now) &&
          (allocation.expiresAt === null || allocation.expiresAt > now),
      ),
    );
    expect(whole.map((allocation) => allocation.id).toSorted()).toEqual(expected.toSorted());
    const rank = new Map(expected.map((id, index) => [id, index]));
    const instantOf = (allocation: (typeof whole)[number]) =>
      [allocation.periodStart.getTime(), allocation.createdAt.getTime()] as const;
    for (const [index, allocation] of whole.entries()) {
      const previous = whole[index - 1];
      if (previous && instantOf(previous).join() !== instantOf(allocation).join()) {
        expect(rank.get(previous.id)).toBeLessThan(rank.get(allocation.id) as number);
      }
    }
    await expectListReadByPage({
      read: (request) =>
        store.forOrganization('org_a', (commerce) => commerce.allocationsInForcePage(now, request)),
      idOf: (allocation) => allocation.id,
      expected,
      remove: remove('catalog_allocations'),
    });
    await expect(
      store.forOrganization('org_x', (commerce) =>
        commerce.allocationsInForcePage(now, { limit: 100 }),
      ),
    ).resolves.toEqual([]);
  });
});
