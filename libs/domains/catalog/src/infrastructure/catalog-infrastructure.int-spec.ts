import { createDatabaseConnection } from '@pilo/database';
import { generateId } from '@pilo/ids';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CommerceEngine } from '../application/commerce-engine.js';
import { RenewDueSubscriptions } from '../application/renew-due-subscriptions.js';
import { ProductGroup } from '../domain/product-group.js';
import { ProductRevision } from '../domain/product-revision.js';
import { ProductTranslation } from '../domain/product-translation.js';
import { Market } from '../domain/market.js';
import { Product } from '../domain/product.js';
import { Price } from '../domain/price.js';
import { Purchase } from '../domain/purchase.js';
import type { CatalogEvent } from '../domain/catalog.types.js';
import type { CatalogEventWriter } from './catalog.types.js';
import { PostgresCommerceStore } from './postgres-commerce.store.js';
import { PostgresMarketRepository } from './postgres-market.repository.js';
import { PostgresProductGroupRepository } from './postgres-product-group.repository.js';
import { PostgresProductTranslationRepository } from './postgres-product-translation.repository.js';
import { PostgresProductRepository } from './postgres-product.repository.js';
import { PostgresPriceRepository } from './postgres-price.repository.js';

const now = new Date('2026-10-05T10:00:00.000Z');

// Keeps the events the store writes (the webhooks outbox is another domain's).
class RecordingEvents implements CatalogEventWriter {
  readonly events: CatalogEvent[] = [];

  async record(_tx: unknown, events: CatalogEvent[]) {
    this.events.push(...events);
  }
}
// Like the API's database user in production: neither superuser nor BYPASSRLS.
const APP_ROLE = 'platform_rls_test';

describe('catalog persistence', () => {
  const admin = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 4 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const products = new PostgresProductRepository(db);
  const prices = new PostgresPriceRepository(db);
  const groups = new PostgresProductGroupRepository(db);
  const markets = new PostgresMarketRepository(db);
  const translations = new PostgresProductTranslationRepository(db);
  const events = new RecordingEvents();
  const store = new PostgresCommerceStore(db, events);
  const engine = new CommerceEngine();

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
    events.events.length = 0;
  });
  afterAll(async () => {
    await restrictedPool.end();
    await admin.pool.end();
  });

  async function proPlan() {
    const group = ProductGroup.create({
      id: 'grp_main',
      key: 'main',
      name: 'Main',
      selection: 'SINGLE',
      now,
    });
    await expect(groups.insert(group)).resolves.toBe('saved');
    const product = Product.create({
      id: 'prd_pro',
      key: 'PRO',
      name: 'Pro',
      kind: 'plan',
      groupId: group.id,
      now,
    });
    const revision = ProductRevision.create({
      id: 'prv_pro_1',
      productId: product.id,
      number: 1,
      entitlements: [{ key: 'projects.max', type: 'limit', mode: 'SET', value: 20 }],
      allocations: [
        {
          unit: 'credits',
          amount: 10_000,
          cadence: 'month',
          expiration: 'end_of_period',
          expirationDays: null,
        },
      ],
      knownTypes: new Map(),
      now,
    });
    await expect(products.insert(product, revision)).resolves.toBe('saved');
    await expect(
      products.insert(
        Product.create({
          id: 'prd_other',
          key: 'PRO',
          name: 'Other',
          kind: 'plan',
          groupId: null,
          now,
        }),
        revision,
      ),
    ).resolves.toBe('key_taken');
    const price = Price.create({
      id: 'prc_pro',
      productId: product.id,
      marketId: null,
      type: 'recurring',
      amount: 2900,
      currency: 'EUR',
      interval: 'month',
      now,
    });
    await prices.insert(price);
    return { product, revision, price };
  }

  it('isolates what organizations own and allows explicit cross-organization reads', async () => {
    const { product, revision, price } = await proPlan();
    const subscribe = (organizationId: string) =>
      store.forOrganization(organizationId, (commerce) =>
        engine.start(commerce, engine.reader(commerce), {
          organizationId,
          revision,
          price,
          quantity: 1,
          now,
        }),
      );
    const subscription = await subscribe('org_a');
    await subscribe('org_b');
    await expect(subscribe('org_a')).rejects.toThrow(
      'already has an active product of the group "main"',
    );

    const { rows } = await restrictedPool.query('select id from subscriptions');
    expect(rows).toEqual([]);
    await expect(store.organizationOfSubscription(subscription.id)).resolves.toBe('org_a');
    expect((await store.organizationsWithRevisions([revision.id])).toSorted()).toEqual([
      'org_a',
      'org_b',
    ]);
    await expect(products.isSold(product.id)).resolves.toBe(true);

    // A product referenced only by a scheduled change is sold too.
    const other = Product.create({
      id: 'prd_team',
      key: 'TEAM',
      name: 'Team',
      kind: 'plan',
      groupId: null,
      now,
    });
    await products.insert(
      other,
      ProductRevision.restore({ ...revision.toState(), id: 'prv_team_1', productId: other.id }),
    );
    await expect(products.isSold(other.id)).resolves.toBe(false);
    await admin.pool.query(`update subscriptions set pending_change = $1 where id = $2`, [
      {
        productId: other.id,
        revisionId: 'prv_team_1',
        priceId: price.id,
        quantity: 1,
        effectiveAt: now.toISOString(),
      },
      subscription.id,
    ]);
    await expect(products.isSold(other.id)).resolves.toBe(true);

    const view = await store.forOrganization('org_a', (commerce) =>
      engine.describe(commerce, engine.reader(commerce), 'org_a', now),
    );
    expect(view.subscriptions.map((item) => item.subscription.organizationId)).toEqual(['org_a']);
    expect(view.entitlements).toEqual({ 'projects.max': 20 });
    expect(view.allocations.map((allocation) => allocation.amount)).toEqual([10_000]);
  });

  it('sweeps organizations with a due autonomous subscription, the longest overdue first', async () => {
    const { revision, price } = await proPlan();
    const subscribe = (organizationId: string) =>
      store.forOrganization(organizationId, (commerce) =>
        engine.start(commerce, engine.reader(commerce), {
          organizationId,
          revision,
          price,
          quantity: 1,
          now,
        }),
      );
    await subscribe('org_a');
    const earlier = await subscribe('org_b');
    const ended = await subscribe('org_c');
    const billing = await subscribe('org_d');
    await subscribe('org_e');
    await admin.pool.query(
      `update subscriptions set current_period_end = current_period_end - interval '1 day',
         billing_anchor = billing_anchor - interval '1 day' where id = $1`,
      [earlier.id],
    );
    await admin.pool.query(`update subscriptions set status = 'ended' where id = $1`, [ended.id]);
    await admin.pool.query(`update subscriptions set management = 'BILLING' where id = $1`, [
      billing.id,
    ]);
    await admin.pool.query(
      `update subscriptions set current_period_end = current_period_end + interval '1 year'
         where organization_id = 'org_e'`,
    );

    await expect(store.organizationsWithDueSubscriptions(now, 10)).resolves.toEqual([]);
    const later = new Date(now.getTime() + 40 * 24 * 60 * 60 * 1000);
    await expect(store.organizationsWithDueSubscriptions(later, 10)).resolves.toEqual([
      'org_b',
      'org_a',
    ]);
    await expect(store.organizationsWithDueSubscriptions(later, 1)).resolves.toEqual(['org_b']);

    events.events.length = 0;
    const sweep = new RenewDueSubscriptions(store, engine, () => later);
    await expect(sweep.execute()).resolves.toEqual({ synced: 2, failed: [] });
    expect(events.events.map((event) => event.type)).toEqual([
      'subscription.renewed',
      'subscription.renewed',
    ]);
    await expect(store.organizationsWithDueSubscriptions(later, 10)).resolves.toEqual([]);
  });

  it('lists subscriptions across organizations for the Sales list, with exclusive statuses', async () => {
    const { product, revision, price } = await proPlan();
    const subscribe = (organizationId: string) =>
      store.forOrganization(organizationId, (commerce) =>
        engine.start(commerce, engine.reader(commerce), {
          organizationId,
          revision,
          price,
          quantity: 1,
          now,
        }),
      );
    const ids: Record<string, string> = {};
    for (const organizationId of ['org_a', 'org_b', 'org_c', 'org_d', 'org_e', 'org_f']) {
      ids[organizationId] = (await subscribe(organizationId)).id;
    }
    const later = new Date(now.getTime() + 86_400_000);
    // org_f is in its free trial (#240); org_a's trial is over.
    await admin.pool.query(`update subscriptions set trial_ends_at = $1 where id = $2`, [
      new Date(now.getTime() + 5 * 86_400_000),
      ids.org_f,
    ]);
    await admin.pool.query(`update subscriptions set trial_ends_at = $1 where id = $2`, [
      now,
      ids.org_a,
    ]);
    // org_b ends at a future date, org_c ended, org_d is past its end before its lazy renewal.
    await admin.pool.query(
      `update subscriptions set status = 'canceled', ends_at = $1 where id = $2`,
      [new Date(now.getTime() + 10 * 86_400_000), ids.org_b],
    );
    await admin.pool.query(
      `update subscriptions set status = 'ended', ends_at = $1 where id = $2`,
      [now, ids.org_c],
    );
    await admin.pool.query(
      `update subscriptions set status = 'canceled', ends_at = $1 where id = $2`,
      [now, ids.org_d],
    );
    const filter = { pastDueIds: [ids.org_e ?? ''], now: later };

    await expect(store.salesSubscriptionCounts(filter, now)).resolves.toEqual({
      trialing: 1,
      active: 1,
      past_due: 1,
      ending: 1,
      ended: 2,
      endedRecently: 2,
    });
    await expect(store.salesSubscriptionCounts(filter, later)).resolves.toMatchObject({
      endedRecently: 0,
    });
    const organizationsOf = async (
      criteria: Partial<Parameters<typeof store.salesSubscriptions>[0]>,
    ) =>
      (await store.salesSubscriptions({ ...filter, limit: 10, ...criteria })).map(
        (subscription) => subscription.organizationId,
      );
    expect((await organizationsOf({ status: 'ended' })).toSorted()).toEqual(['org_c', 'org_d']);
    expect(await organizationsOf({ status: 'past_due' })).toEqual(['org_e']);
    expect(await organizationsOf({ status: 'trialing' })).toEqual(['org_f']);
    expect(
      await organizationsOf({ status: 'active', organizationIds: ['org_a', 'org_b'] }),
    ).toEqual(['org_a']);
    expect(await organizationsOf({ organizationIds: [] })).toEqual([]);
    // Created in [from, to) (#217).
    expect(await organizationsOf({ from: later })).toEqual([]);
    expect(await organizationsOf({ to: now })).toEqual([]);
    expect(await organizationsOf({ from: now, to: later })).toHaveLength(6);
    expect(await organizationsOf({ productId: 'prd_other' })).toEqual([]);
    expect(await organizationsOf({ productId: product.id })).toHaveLength(6);
    // Newest first, then the next page before the last id.
    const [first, second] = await store.salesSubscriptions({ ...filter, limit: 2 });
    const rest = await store.salesSubscriptions({ ...filter, limit: 10, before: second?.id });
    expect(rest).toHaveLength(4);
    expect(rest.every((subscription) => subscription.id < (second?.id ?? ''))).toBe(true);
    expect((first?.id ?? '') > (second?.id ?? '')).toBe(true);
    // Only the cross-tenant read reaches them.
    expect((await restrictedPool.query('select id from subscriptions')).rows).toEqual([]);
  });

  it('lists purchases across organizations for the Sales list, with counts per status', async () => {
    const { product, revision, price } = await proPlan();
    const day = 86_400_000;
    // org_a 40 days ago, refunded; org_b through billing; org_c today. Ids follow creation.
    const bought = [
      { organizationId: 'org_a', at: new Date(now.getTime() - 40 * day), reference: null },
      { organizationId: 'org_b', at: new Date(now.getTime() - 2 * day), reference: 'bck_1' },
      { organizationId: 'org_c', at: now, reference: null },
    ].map(({ organizationId, at, reference }) =>
      Purchase.complete({
        id: generateId('pur', at.getTime()),
        organizationId,
        productId: product.id,
        revisionId: revision.id,
        priceId: price.id,
        quantity: 1,
        reference,
        now: at,
      }),
    );
    bought[0]?.refund(now);
    for (const purchase of bought) {
      await store.forOrganization(purchase.organizationId, (commerce) =>
        commerce.insertPurchase(purchase),
      );
    }
    const recentSince = new Date(now.getTime() - 30 * day);

    await expect(store.salesPurchaseCounts({}, recentSince)).resolves.toEqual({
      completed: 2,
      refunded: 1,
      purchasedRecently: 2,
    });
    await expect(
      store.salesPurchaseCounts({ organizationIds: ['org_a'] }, recentSince),
    ).resolves.toEqual({ completed: 0, refunded: 1, purchasedRecently: 0 });
    const organizationsOf = async (criteria: Partial<Parameters<typeof store.salesPurchases>[0]>) =>
      (await store.salesPurchases({ limit: 10, ...criteria })).map(
        (purchase) => purchase.organizationId,
      );
    expect(await organizationsOf({})).toEqual(['org_c', 'org_b', 'org_a']);
    expect(await organizationsOf({ status: 'refunded' })).toEqual(['org_a']);
    expect(await organizationsOf({ organizationIds: [] })).toEqual([]);
    expect(await organizationsOf({ productId: 'prd_other' })).toEqual([]);
    const [, second] = await store.salesPurchases({ limit: 2 });
    expect(await organizationsOf({ before: second?.id })).toEqual(['org_a']);
    const [billing] = await store.salesPurchases({ limit: 1, before: bought[2]?.id });
    expect(billing?.reference).toBe('bck_1');
    // Only the cross-tenant read reaches them.
    expect((await restrictedPool.query('select id from purchases')).rows).toEqual([]);
  });

  it('counts who holds a product, by revision and price, across organizations (#218)', async () => {
    const { product, revision, price } = await proPlan();
    const subscribe = (organizationId: string, quantity: number) =>
      store.forOrganization(organizationId, (commerce) =>
        engine.start(commerce, engine.reader(commerce), {
          organizationId,
          revision,
          price,
          quantity,
          now,
        }),
      );
    const ids: Record<string, string> = {};
    for (const [organizationId, quantity] of [
      ['org_a', 1],
      ['org_b', 2],
      ['org_c', 1],
      ['org_d', 1],
    ] as const) {
      ids[organizationId] = (await subscribe(organizationId, quantity)).id;
    }
    // org_c ended, org_d is past its end before its lazy renewal: neither holds it any more.
    await admin.pool.query(
      `update subscriptions set status = 'ended', ends_at = $1 where id = $2`,
      [now, ids.org_c],
    );
    await admin.pool.query(
      `update subscriptions set status = 'canceled', ends_at = $1 where id = $2`,
      [now, ids.org_d],
    );
    // org_b is scheduled to move to a revision 2.
    await admin.pool.query(`update subscriptions set pending_change = $1 where id = $2`, [
      JSON.stringify({
        productId: product.id,
        revisionId: 'prv_pro_2',
        priceId: price.id,
        quantity: 2,
        effectiveAt: now.toISOString(),
      }),
      ids.org_b,
    ]);
    // org_a also bought it once; org_e's purchase was refunded.
    for (const [organizationId, refunded] of [
      ['org_a', false],
      ['org_e', true],
    ] as const) {
      const purchase = Purchase.complete({
        id: generateId('pur'),
        organizationId,
        productId: product.id,
        revisionId: revision.id,
        priceId: price.id,
        quantity: 1,
        reference: null,
        now,
      });
      if (refunded) {
        purchase.refund(now);
      }
      await store.forOrganization(organizationId, (commerce) => commerce.insertPurchase(purchase));
    }

    const counts = await store.productCustomerCounts(product.id, now);
    expect(counts.holdings.toSorted((a, b) => a.kind.localeCompare(b.kind))).toEqual([
      { kind: 'purchase', revisionId: revision.id, priceId: price.id, count: 1, quantity: 1 },
      { kind: 'subscription', revisionId: revision.id, priceId: price.id, count: 2, quantity: 3 },
    ]);
    expect(counts.organizationsByRevision).toEqual([{ revisionId: revision.id, organizations: 2 }]);
    expect(counts.scheduledByRevision).toEqual([{ revisionId: 'prv_pro_2', subscriptions: 1 }]);
    expect(counts.organizations).toBe(2);
    await expect(store.productCustomerCounts('prd_other', now)).resolves.toEqual({
      holdings: [],
      organizationsByRevision: [],
      scheduledByRevision: [],
      organizations: 0,
    });
  });

  it('reads the holdings of revisions across organizations, for a migration preview (#218)', async () => {
    const { product, revision, price } = await proPlan();
    const subscribe = (organizationId: string) =>
      store.forOrganization(organizationId, (commerce) =>
        engine.start(commerce, engine.reader(commerce), {
          organizationId,
          revision,
          price,
          quantity: 1,
          now,
        }),
      );
    const kept = await subscribe('org_a');
    const ended = await subscribe('org_b');
    await admin.pool.query(
      `update subscriptions set status = 'ended', ends_at = $1 where id = $2`,
      [now, ended.id],
    );
    const purchases = ['org_c', 'org_d'].map((organizationId) =>
      Purchase.complete({
        id: generateId('pur'),
        organizationId,
        productId: product.id,
        revisionId: revision.id,
        priceId: price.id,
        quantity: 1,
        reference: null,
        now,
      }),
    );
    purchases[1]?.refund(now);
    for (const purchase of purchases) {
      await store.forOrganization(purchase.organizationId, (commerce) =>
        commerce.insertPurchase(purchase),
      );
    }

    const held = await store.holdingsOfRevisions([revision.id]);
    expect(held.subscriptions.map((subscription) => subscription.id)).toEqual([kept.id]);
    expect(held.purchases.map((purchase) => purchase.organizationId)).toEqual(['org_c']);
    await expect(store.holdingsOfRevisions([])).resolves.toEqual({
      subscriptions: [],
      purchases: [],
    });
    await expect(store.holdingsOfRevisions(['prv_none'])).resolves.toEqual({
      subscriptions: [],
      purchases: [],
    });
  });

  it('renews allocations once, even under concurrent reads', async () => {
    const { revision, price } = await proPlan();
    await store.forOrganization('org_a', (commerce) =>
      engine.start(commerce, engine.reader(commerce), {
        organizationId: 'org_a',
        revision,
        price,
        quantity: 1,
        now,
      }),
    );
    const later = new Date(now.getTime() + 70 * 86_400_000);
    await Promise.all(
      [1, 2, 3].map(() =>
        store.forOrganization('org_a', (commerce) =>
          engine.describe(commerce, engine.reader(commerce), 'org_a', later),
        ),
      ),
    );
    const { rows } = await admin.pool.query<{ period_start: Date }>(
      'select period_start from catalog_allocations order by period_start',
    );
    expect(rows.map((row) => row.period_start.toISOString())).toEqual([
      '2026-10-05T10:00:00.000Z',
      '2026-11-05T10:00:00.000Z',
      '2026-12-05T10:00:00.000Z',
    ]);
    // One renewal for the periods that passed, written once whatever the concurrent reads.
    expect(events.events.map((event) => event.type)).toEqual([
      'subscription.started',
      'subscription.renewed',
    ]);
    expect(events.events[1]?.data).toMatchObject({
      organizationId: 'org_a',
      priceId: price.id,
      currentPeriodStart: '2026-12-05T10:00:00.000Z',
    });
  });

  it('never takes a second connection under an organization lock', async () => {
    const { revision, price } = await proPlan();
    await store.forOrganization('org_a', (commerce) =>
      engine.start(commerce, engine.reader(commerce), {
        organizationId: 'org_a',
        revision,
        price,
        quantity: 1,
        now,
      }),
    );
    // More concurrent requests than connections: each waits for the lock holding one.
    const tinyPool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
    tinyPool.on('connect', (client) => {
      void client.query(`set role ${APP_ROLE}`);
    });
    const tinyStore = new PostgresCommerceStore(
      drizzle({ client: tinyPool }),
      new RecordingEvents(),
    );
    const later = new Date(now.getTime() + 40 * 86_400_000);
    try {
      const views = await Promise.all(
        [1, 2, 3, 4, 5, 6].map(() =>
          tinyStore.forOrganization('org_a', (commerce) =>
            engine.describe(commerce, engine.reader(commerce), 'org_a', later),
          ),
        ),
      );
      expect(views.map((view) => view.entitlements)).toEqual(
        Array.from({ length: 6 }, () => ({ 'projects.max': 20 })),
      );
    } finally {
      await tinyPool.end();
    }
  });

  it('stores markets and editable translations', async () => {
    const { revision } = await proPlan();
    const fr = Market.create({
      id: 'mkt_fr',
      key: 'FR',
      name: 'France',
      countries: ['FR', 'BE'],
      currency: 'EUR',
      now,
    });
    await expect(markets.insert(fr)).resolves.toBe('saved');
    expect((await markets.findByKey('FR'))?.countries).toEqual(['BE', 'FR']);
    const write = (name: string) =>
      ProductTranslation.write({
        revisionId: revision.id,
        locale: 'fr-FR',
        content: { name, shortDescription: null, description: null, highlights: ['20 projets'] },
        now,
      });
    await translations.put(write('Pro'));
    await translations.put(write('Pro (corrigé)'));
    const stored = await translations.listForRevisions([revision.id]);
    expect(stored.map((translation) => translation.toState().name)).toEqual(['Pro (corrigé)']);
    await expect(translations.delete(revision.id, 'fr-FR')).resolves.toBe(true);
    await expect(groups.hasProducts('grp_main')).resolves.toBe(true);
  });
});
