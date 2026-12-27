import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BillingPurchase } from '../domain/billing-purchase.js';
import { BillingSubscription } from '../domain/billing-subscription.js';
import type { BillingOutboundEvent, RevenueEntryState } from '../domain/billing.types.js';
import { Checkout } from '../domain/checkout.js';
import { Discount } from '../domain/discount.js';
import { ProviderConfiguration } from '../domain/provider-configuration.js';
import { ScheduledAction } from '../domain/scheduled-action.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import { PriceMapping } from '../domain/price-mapping.js';
import { PostgresDiscountRepository } from './postgres-discount.repository.js';
import { PostgresImportedProductRepository } from './postgres-imported-product.repository.js';
import { PostgresPriceMappingRepository } from './postgres-price-mapping.repository.js';
import { PostgresProductTaxCodeRepository } from './postgres-product-tax-code.repository.js';
import { PostgresProviderProductRepository } from './postgres-provider-product.repository.js';
import { PostgresProviderConfigurationRepository } from './postgres-provider-configuration.repository.js';
import { PostgresRevenueReader } from './postgres-revenue.reader.js';
import type { BillingEventWriter } from './billing.types.js';
import { PostgresSalesStore } from './postgres-sales.store.js';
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
    accountName: null,
    livemode: false,
    apiSecret: 'ciphertext',
    webhookSecret: 'ciphertext',
    webhookEndpointId: null,
    webhookUrl: null,
    now,
  });

const ids = (checkouts: Checkout[]) => checkouts.map((checkout) => checkout.toState().id);

// Keeps the events the store writes (the webhooks outbox is another domain's).
class RecordingEvents implements BillingEventWriter {
  readonly events: BillingOutboundEvent[] = [];

  async record(_tx: unknown, events: BillingOutboundEvent[]) {
    this.events.push(...events);
  }
}

describe('billing persistence', () => {
  const outbound = new RecordingEvents();
  const admin = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 4 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const configurations = new PostgresProviderConfigurationRepository(db);
  // A checkout row of bpc_a (the analytics read their status, amount and date).
  const insertCheckout = (
    id: string,
    status: string,
    createdAt: Date,
    amount: number,
    organizationId = 'org_a',
  ) =>
    admin.pool.query(
      `insert into billing_checkouts (id, organization_id, provider_configuration_id, account_id,
         mode, catalog_price_id, product_revision_id, product_name, external_price_id, amount,
         currency, quantity, status, created_at, updated_at)
       values ($1, $5, 'bpc_a', 'usr_ada', 'payment', 'prc_pack', 'prv_pack_1', 'Pack',
         'price_pack', $4, 'EUR', 1, $2, $3, $3)`,
      [id, status, createdAt, amount, organizationId],
    );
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
  beforeEach(async () => {
    await truncateAllTables(admin.pool);
    outbound.events.length = 0;
  });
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

  it('keeps the webhook address registered at the provider, null when given by hand (#459)', async () => {
    const url = 'https://api.acme.test/v1/billing/webhooks/stripe/stripe-a';
    await configurations.activate(
      ProviderConfiguration.restore({
        ...configuration('bpc_a').toState(),
        webhookEndpointId: 'we_1',
        webhookUrl: url,
      }),
      now,
    );
    await configurations.activate(configuration('bpc_b'), now);
    expect((await configurations.findById('bpc_a'))?.webhookUrl).toBe(url);
    expect((await configurations.active())?.webhookUrl).toBeNull();
    expect((await configurations.list()).map((listed) => [listed.id, listed.webhookUrl])).toEqual(
      expect.arrayContaining([
        ['bpc_a', url],
        ['bpc_b', null],
      ]),
    );
    // A configuration connected before the address was kept reads as null.
    await admin.pool.query(
      `update billing_provider_configurations set webhook_url = null where id = 'bpc_a'`,
    );
    expect((await configurations.findById('bpc_a'))?.webhookUrl).toBeNull();
  });

  it('erases the secrets of a retired configuration, whatever the application does', async () => {
    const retired = configuration('bpc_a');
    await configurations.activate(retired, now);
    await configurations.activate(configuration('bpc_b'), now);
    const loaded = await configurations.findById('bpc_a');
    loaded?.retire(now);
    if (loaded) {
      await configurations.save(loaded);
    }
    expect((await configurations.findById('bpc_a'))?.toState()).toMatchObject({
      apiSecret: null,
      webhookSecret: null,
      retiredAt: now,
    });
    expect((await configurations.list()).map(({ status }) => status)).toEqual(
      expect.arrayContaining(['RETIRED', 'ACTIVE']),
    );
    await expect(
      admin.pool.query(
        `update billing_provider_configurations set api_secret = 'x' where id = 'bpc_a'`,
      ),
    ).rejects.toThrow('billing_provider_configurations_retired_check');
    await expect(
      admin.pool.query(
        `update billing_provider_configurations set retired_at = now(), api_secret = null, webhook_secret = null where id = 'bpc_b'`,
      ),
    ).rejects.toThrow('billing_provider_configurations_retired_check');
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
          kind: 'CHECKOUT_UPDATED',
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

  it('keeps one purchase per checkout and payment, whatever the events', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    const sales = new PostgresSalesStore(db, outbound);
    const checkout = Checkout.open({
      id: 'chk_1',
      organizationId: 'org_a',
      providerConfigurationId: 'bpc_a',
      accountId: 'usr_ada',
      mode: 'payment',
      sale: {
        catalogPriceId: 'prc_pack',
        productRevisionId: 'prv_pack_1',
        productName: 'Pack',
        discountId: null,
        promotionCodeId: null,
        promotionCode: null,
        discountAmount: 0,
        trialDays: null,
        taxHandling: 'none',
        priceTaxBehavior: null,
        interval: null,
        intervalCount: null,
        externalPriceId: 'price_pack',
        amount: 2000,
        currency: 'EUR',
        quantity: 1,
      },
      now,
    });
    checkout.started('cs_1', 'https://pay.test/cs_1', now);
    await sales.forOrganization('org_a', (organization) => organization.insertCheckout(checkout));
    // Tenant-owned; the worker finds the organization from the provider's session only.
    const { rows } = await restrictedPool.query('select id from billing_checkouts');
    expect(rows).toEqual([]);
    await expect(sales.organizationOfSession('bpc_a', 'cs_1')).resolves.toBe('org_a');
    await expect(sales.organizationOfSession('bpc_a', 'cs_other')).resolves.toBeNull();
    const purchase = (id: string, checkoutId: string, payment: string) =>
      BillingPurchase.paid({
        id,
        organizationId: 'org_a',
        checkoutId,
        providerConfigurationId: 'bpc_a',
        externalPaymentId: payment,
        amount: 2000,
        currency: 'EUR',
        paidAt: now,
      });
    await sales.forOrganization('org_a', (organization) =>
      organization.insertPurchase(purchase('bpu_1', 'chk_1', 'pi_1')),
    );
    await expect(
      sales.forOrganization('org_a', (organization) =>
        organization.insertPurchase(purchase('bpu_2', 'chk_1', 'pi_2')),
      ),
    ).rejects.toThrow();
    const stored = await sales.forOrganization('org_a', (organization) =>
      organization.purchaseOfCheckout('chk_1'),
    );
    expect(stored?.id).toBe('bpu_1');
  });

  it("keeps a subscription's discount and when it ends (ADR-017 § 3)", async () => {
    await configurations.activate(configuration('bpc_a'), now);
    const discount = Discount.create({
      id: 'dsc_1',
      name: 'Launch',
      percentOff: null,
      amountOff: 500,
      currency: 'EUR',
      duration: 'REPEATING',
      durationMonths: 3,
      productIds: [],
      maxRedemptions: null,
      expiresAt: null,
      now,
    });
    await new PostgresDiscountRepository(db).insert(discount);
    const sales = new PostgresSalesStore(db, outbound);
    const checkout = Checkout.open({
      id: 'chk_1',
      organizationId: 'org_a',
      providerConfigurationId: 'bpc_a',
      accountId: 'usr_ada',
      mode: 'subscription',
      sale: {
        catalogPriceId: 'prc_pro',
        productRevisionId: 'prv_pro_1',
        productName: 'Pro',
        discountId: null,
        promotionCodeId: null,
        promotionCode: null,
        discountAmount: 0,
        trialDays: null,
        taxHandling: 'none',
        priceTaxBehavior: null,
        interval: null,
        intervalCount: null,
        externalPriceId: 'price_pro',
        amount: 2900,
        currency: 'EUR',
        quantity: 1,
      },
      now,
    });
    const subscription = BillingSubscription.started({
      id: 'bsb_1',
      organizationId: 'org_a',
      checkoutId: 'chk_1',
      providerConfigurationId: 'bpc_a',
      provider: {
        externalSubscriptionId: 'sub_1',
        status: 'active',
        currentPeriodStart: now,
        currentPeriodEnd: new Date('2026-11-05T10:00:00.000Z'),
        cancelAtPeriodEnd: false,
        externalPriceId: 'price_pro',
        quantity: 1,
        currentPeriodPaid: true,
        latestInvoice: null,
        trialEndsAt: null,
      },
      plan: { catalogPriceId: 'prc_pro', quantity: 1 },
      discount: discount.toState(),
      now,
    });
    await sales.forOrganization('org_a', async (organization) => {
      await organization.insertCheckout(checkout);
      await organization.insertSubscription(subscription);
    });
    const stored = await sales.forOrganization('org_a', (organization) =>
      organization.findSubscription('bsb_1'),
    );
    const endsAt = new Date(now);
    endsAt.setUTCMonth(endsAt.getUTCMonth() + 3);
    expect(stored?.toState().discount).toEqual({
      discountId: 'dsc_1',
      percentOff: null,
      amountOff: 500,
      currency: 'EUR',
      endsAt,
    });
  });

  it('keeps one subscription per checkout and provider subscription, and plans each action once', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    const sales = new PostgresSalesStore(db, outbound);
    const checkout = Checkout.open({
      id: 'chk_1',
      organizationId: 'org_a',
      providerConfigurationId: 'bpc_a',
      accountId: 'usr_ada',
      mode: 'subscription',
      sale: {
        catalogPriceId: 'prc_pro',
        productRevisionId: 'prv_pro_1',
        productName: 'Pro',
        discountId: null,
        promotionCodeId: null,
        promotionCode: null,
        discountAmount: 0,
        trialDays: null,
        taxHandling: 'none',
        priceTaxBehavior: null,
        interval: null,
        intervalCount: null,
        externalPriceId: 'price_pro',
        amount: 2900,
        currency: 'EUR',
        quantity: 1,
      },
      now,
    });
    checkout.started('cs_1', 'https://pay.test/cs_1', now);
    const periodEnd = new Date('2026-11-05T10:00:00.000Z');
    const subscription = (id: string, externalSubscriptionId: string) =>
      BillingSubscription.started({
        id,
        organizationId: 'org_a',
        checkoutId: 'chk_1',
        providerConfigurationId: 'bpc_a',
        provider: {
          externalSubscriptionId,
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
          externalPriceId: 'price_pro',
          quantity: 1,
          currentPeriodPaid: true,
          latestInvoice: null,
          trialEndsAt: null,
        },
        plan: { catalogPriceId: 'prc_pro', quantity: 1 },
        now,
      });
    await sales.forOrganization('org_a', async (organization) => {
      await organization.insertCheckout(checkout);
      await organization.insertSubscription(subscription('bsb_1', 'sub_1'));
    });
    expect(
      (await sales.forOrganization('org_a', (organization) => organization.findCheckout('chk_1')))
        ?.mode,
    ).toBe('subscription');
    // Tenant-owned; the worker finds the organization from the provider's subscription only.
    expect((await restrictedPool.query('select id from billing_subscriptions')).rows).toEqual([]);
    await expect(sales.organizationOfSubscription('bpc_a', 'sub_1')).resolves.toBe('org_a');
    await expect(sales.organizationOfSubscription('bpc_a', 'sub_x')).resolves.toBeNull();
    // Counted across organizations, so the admin knows whether the configuration can retire.
    await expect(configurations.usage('bpc_a')).resolves.toEqual({
      subscriptions: 1,
      checkouts: 1,
    });
    await expect(
      sales.forOrganization('org_b', (organization) => organization.findSubscription('bsb_1')),
    ).resolves.toBeNull();
    await expect(
      sales.forOrganization('org_a', (organization) =>
        organization.insertSubscription(subscription('bsb_2', 'sub_2')),
      ),
    ).rejects.toThrow();
    const stored = await sales.forOrganization('org_a', async (organization) => {
      const found = (await organization.findSubscriptionByExternal('bpc_a', 'sub_1'))!;
      found.linked('sub_catalog');
      found.converge(
        {
          externalSubscriptionId: 'sub_1',
          status: 'past_due',
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: true,
          externalPriceId: 'price_pro',
          quantity: 1,
          currentPeriodPaid: true,
          latestInvoice: null,
          trialEndsAt: null,
        },
        now,
      );
      found.changeRequested({
        catalogPriceId: 'prc_team',
        revisionId: 'prv_team_1',
        quantity: 2,
        externalPriceId: 'price_team',
        timing: 'NEXT_PERIOD',
        requestedAt: now,
      });
      await organization.saveSubscription(found);
      return organization.subscriptionOfCheckout('chk_1');
    });
    expect(stored?.toState()).toMatchObject({
      id: 'bsb_1',
      status: 'PAST_DUE',
      catalogSubscriptionId: 'sub_catalog',
      cancelAtPeriodEnd: true,
      currentPeriodEnd: periodEnd,
      catalogPriceId: 'prc_pro',
      quantity: 1,
      // Stored as jsonb, read back with its date.
      pendingChange: { catalogPriceId: 'prc_team', quantity: 2, requestedAt: now },
    });
    const action = (id: string) =>
      ScheduledAction.plan({
        id,
        organizationId: 'org_a',
        billingSubscriptionId: 'bsb_1',
        type: 'PAYMENT_GRACE_EXPIRED',
        executeAt: periodEnd,
        deduplicationKey: `grace:bsb_1:${periodEnd.toISOString()}`,
        now,
      });
    const planned = await sales.forOrganization('org_a', async (organization) => [
      await organization.insertAction(action('bsa_1')),
      await organization.insertAction(action('bsa_2')),
    ]);
    expect(planned).toEqual([true, false]);
    // Read across organizations for the admin's Sales list, with the grace still pending.
    await expect(sales.pastDueSubscriptions()).resolves.toEqual([
      { organizationId: 'org_a', catalogSubscriptionId: 'sub_catalog', graceEndsAt: periodEnd },
    ]);
    await sales.forOrganization('org_a', async (organization) => {
      const found = (await organization.findAction('bsa_1'))!;
      expect(await organization.pendingActions('bsb_1')).toHaveLength(1);
      found.cancelled(now);
      await organization.saveAction(found);
      expect(await organization.pendingActions('bsb_1')).toEqual([]);
    });
    await expect(sales.pastDueSubscriptions()).resolves.toEqual([
      { organizationId: 'org_a', catalogSubscriptionId: 'sub_catalog', graceEndsAt: null },
    ]);
    expect((await restrictedPool.query('select id from billing_scheduled_actions')).rows).toEqual(
      [],
    );
    await expect(
      sales.forOrganization('org_b', (organization) => organization.findAction('bsa_1')),
    ).resolves.toBeNull();
  });

  it('reads checkouts across organizations for the admin’s Sales list', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    const sales = new PostgresSalesStore(db, outbound);
    const open = (id: string, organizationId: string) =>
      Checkout.open({
        id,
        organizationId,
        providerConfigurationId: 'bpc_a',
        accountId: 'usr_ada',
        mode: 'payment',
        sale: {
          catalogPriceId: 'prc_pack',
          productRevisionId: 'prv_pack_1',
          productName: 'Pack',
          discountId: null,
          promotionCodeId: null,
          promotionCode: null,
          discountAmount: 0,
          trialDays: null,
          taxHandling: 'none',
          priceTaxBehavior: null,
          interval: null,
          intervalCount: null,
          externalPriceId: 'price_pack',
          amount: 2000,
          currency: 'EUR',
          quantity: 1,
        },
        now,
      });
    const failed = open('chk_2', 'org_b');
    failed.abandoned(now);
    for (const checkout of [open('chk_1', 'org_a'), failed, open('chk_3', 'org_a')]) {
      await sales.forOrganization(checkout.toState().organizationId, (organization) =>
        organization.insertCheckout(checkout),
      );
    }
    // An expiry is reported once, however often the provider repeats it.
    for (const _ of [1, 2]) {
      // oxlint-disable-next-line no-await-in-loop
      await sales.forOrganization('org_a', async (organization) => {
        const checkout = (await organization.findCheckout('chk_3'))!;
        checkout.converge(
          {
            externalSessionId: 'cs_3',
            reference: 'chk_3',
            status: 'EXPIRED',
            paymentStatus: 'UNPAID',
            externalPaymentId: null,
            externalSubscriptionId: null,
            amountTotal: null,
            amountTax: 0,
            currency: null,
          },
          now,
        );
        await organization.saveCheckout(checkout);
      });
    }
    expect(outbound.events).toMatchObject([
      {
        type: 'checkout.expired',
        data: {
          checkoutId: 'chk_3',
          organizationId: 'org_a',
          accountId: 'usr_ada',
          priceId: 'prc_pack',
          amount: 2000,
          currency: 'EUR',
        },
      },
    ]);
    expect(ids(await sales.salesCheckouts({ limit: 10 }))).toEqual(['chk_3', 'chk_2', 'chk_1']);
    expect(ids(await sales.salesCheckouts({ limit: 10, before: 'chk_3' }))).toEqual([
      'chk_2',
      'chk_1',
    ]);
    expect(ids(await sales.salesCheckouts({ limit: 10, status: 'FAILED' }))).toEqual(['chk_2']);
    expect(ids(await sales.salesCheckouts({ limit: 10, status: 'EXPIRED' }))).toEqual(['chk_3']);
    expect(ids(await sales.salesCheckouts({ limit: 10, organizationIds: ['org_a'] }))).toEqual([
      'chk_3',
      'chk_1',
    ]);
    expect(await sales.salesCheckouts({ limit: 10, organizationIds: [] })).toEqual([]);
    await expect(sales.salesCheckoutCounts({})).resolves.toEqual({
      pending: 1,
      paid: 0,
      failed: 1,
      expired: 1,
    });
    await expect(sales.salesCheckoutCounts({ organizationIds: ['org_b'] })).resolves.toEqual({
      pending: 0,
      paid: 0,
      failed: 1,
      expired: 0,
    });
    // Created in [from, to) (#217).
    const after = new Date(now.getTime() + 1);
    expect(ids(await sales.salesCheckouts({ limit: 10, from: now, to: after }))).toHaveLength(3);
    expect(await sales.salesCheckouts({ limit: 10, from: after })).toEqual([]);
    expect(await sales.salesCheckouts({ limit: 10, to: now })).toEqual([]);
    await expect(sales.salesCheckoutCounts({ from: after })).resolves.toEqual({
      pending: 0,
      paid: 0,
      failed: 0,
      expired: 0,
    });
  });

  it('appends to the revenue journal once per key, isolated per organization', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    const sales = new PostgresSalesStore(db, outbound);
    const entry = (id: string, key: string) => ({
      id,
      organizationId: 'org_a',
      providerConfigurationId: 'bpc_a',
      kind: 'SUBSCRIPTION_ENDED' as const,
      billingSubscriptionId: null,
      billingPurchaseId: null,
      currency: 'EUR',
      collected: 0,
      tax: 0,
      mrrChange: -2900,
      externalInvoiceId: null,
      deduplicationKey: key,
      occurredAt: now,
    });
    await sales.forOrganization('org_a', (organization) =>
      organization.recordRevenue([entry('bre_1', 'ended:bsb_1'), entry('bre_2', 'ended:bsb_2')]),
    );
    // A replay with new ids records nothing more.
    await sales.forOrganization('org_a', (organization) =>
      organization.recordRevenue([entry('bre_3', 'ended:bsb_1')]),
    );
    const { rows } = await admin.pool.query(
      'select id, mrr_change from billing_revenue_entries order by id',
    );
    expect(rows).toEqual([
      { id: 'bre_1', mrr_change: -2900 },
      { id: 'bre_2', mrr_change: -2900 },
    ]);
    // Tenant-owned: the restricted role sees nothing outside an organization's context.
    expect((await restrictedPool.query('select id from billing_revenue_entries')).rows).toEqual([]);
  });

  it('aggregates the revenue journal and the checkouts for the admin analytics', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    const sales = new PostgresSalesStore(db, outbound);
    const reader = new PostgresRevenueReader(db);
    const day = (offset: number) => new Date(now.getTime() + offset * 86_400_000);
    const entry = (
      id: string,
      organizationId: string,
      kind: RevenueEntryState['kind'],
      fields: Partial<RevenueEntryState>,
    ): RevenueEntryState => ({
      id,
      organizationId,
      providerConfigurationId: 'bpc_a',
      kind,
      billingSubscriptionId: null,
      billingPurchaseId: null,
      currency: 'EUR',
      collected: 0,
      tax: 0,
      mrrChange: 0,
      externalInvoiceId: null,
      deduplicationKey: id,
      occurredAt: now,
      ...fields,
    });
    // A subscription and its paid checkout, long before the periods read.
    const subscription = async (id: string, organizationId: string, cancelAtPeriodEnd: boolean) => {
      await insertCheckout(`chk_${id}`, 'PAID', day(-100), 2900, organizationId);
      await admin.pool.query(
        `insert into billing_subscriptions (id, organization_id, checkout_id, provider_configuration_id,
           external_subscription_id, status, current_period_start, current_period_end,
           cancel_at_period_end, created_at, updated_at)
         values ($1, $2, $3, 'bpc_a', $1, 'ACTIVE', now(), now(), $4, now(), now())`,
        [id, organizationId, `chk_${id}`, cancelAtPeriodEnd],
      );
    };
    await subscription('bsb_a', 'org_a', false);
    await subscription('bsb_b', 'org_b', true);
    await subscription('bsb_c', 'org_b', false);
    await sales.forOrganization('org_a', (organization) =>
      organization.recordRevenue([
        entry('bre_1', 'org_a', 'SUBSCRIPTION_STARTED', {
          billingSubscriptionId: 'bsb_a',
          collected: 2900,
          mrrChange: 2900,
          occurredAt: day(-10),
        }),
        entry('bre_2', 'org_a', 'SUBSCRIPTION_CHANGED', {
          billingSubscriptionId: 'bsb_a',
          mrrChange: -900,
          occurredAt: day(-1),
        }),
      ]),
    );
    await sales.forOrganization('org_b', (organization) =>
      organization.recordRevenue([
        entry('bre_3', 'org_b', 'SUBSCRIPTION_STARTED', {
          billingSubscriptionId: 'bsb_b',
          collected: 9900,
          mrrChange: 9900,
          occurredAt: day(-1),
        }),
        entry('bre_4', 'org_b', 'SUBSCRIPTION_STARTED', {
          billingSubscriptionId: 'bsb_c',
          currency: 'USD',
          collected: 1000,
          mrrChange: 1000,
          occurredAt: day(-1),
        }),
        entry('bre_5', 'org_b', 'SUBSCRIPTION_ENDED', {
          billingSubscriptionId: 'bsb_c',
          currency: 'USD',
          mrrChange: -1000,
          occurredAt: day(0),
        }),
      ]),
    );

    await expect(reader.revenueBefore(day(-5))).resolves.toEqual([
      { kind: 'SUBSCRIPTION_STARTED', currency: 'EUR', count: 1, mrrChange: 2900 },
    ]);
    const buckets = await reader.revenueBuckets(day(-5), day(1), 'day');
    expect(buckets).toHaveLength(4);
    expect(buckets).toContainEqual({
      bucket: new Date('2026-10-04T00:00:00.000Z'),
      kind: 'SUBSCRIPTION_CHANGED',
      currency: 'EUR',
      count: 1,
      collected: 0,
      mrrChange: -900,
      mrrUp: 0,
      mrrDown: 900,
    });
    expect(buckets).toContainEqual(
      expect.objectContaining({
        bucket: new Date('2026-10-05T00:00:00.000Z'),
        kind: 'SUBSCRIPTION_ENDED',
        currency: 'USD',
        mrrDown: 1000,
      }),
    );
    expect(
      (await reader.revenueBuckets(day(-30), day(1), 'month')).map((row) => row.bucket),
    ).toContainEqual(new Date('2026-10-01T00:00:00.000Z'));
    // Paying now: org_a and org_b in EUR; org_b's USD subscription ended.
    await expect(reader.payingOrganizations()).resolves.toEqual([{ currency: 'EUR', count: 2 }]);
    // bsb_b ends at its period end: its MRR is at risk.
    await expect(reader.mrrAtRisk()).resolves.toEqual([{ currency: 'EUR', amount: 9900 }]);
    // MRR per organization now; org_b's USD subscription ended (zero left out).
    await expect(reader.organizationMrr(['org_a', 'org_b', 'org_c'])).resolves.toEqual([
      { organizationId: 'org_a', currency: 'EUR', amount: 2000 },
      { organizationId: 'org_b', currency: 'EUR', amount: 9900 },
    ]);
    await expect(reader.organizationMrr([])).resolves.toEqual([]);
    // Ranked in one currency, highest first (#532).
    await expect(
      reader.rankOrganizations({ by: 'MRR', currency: 'EUR', limit: 10 }),
    ).resolves.toEqual([
      { organizationId: 'org_b', currency: 'EUR', amount: 9900 },
      { organizationId: 'org_a', currency: 'EUR', amount: 2000 },
    ]);
    await expect(
      reader.rankOrganizations({ by: 'MRR', currency: 'EUR', limit: 1 }),
    ).resolves.toHaveLength(1);
    await expect(
      reader.rankOrganizations({ by: 'REVENUE', currency: 'USD', limit: 10 }),
    ).resolves.toEqual([{ organizationId: 'org_b', currency: 'USD', amount: 1000 }]);
    // Collected since the start, with the payments counted (#215).
    await expect(reader.organizationRevenue('org_b')).resolves.toEqual([
      { currency: 'EUR', amount: 9900, payments: 1 },
      { currency: 'USD', amount: 1000, payments: 1 },
    ]);
    await expect(reader.organizationRevenue('org_a')).resolves.toEqual([
      { currency: 'EUR', amount: 2900, payments: 1 },
    ]);
    await expect(reader.organizationRevenue('org_c')).resolves.toEqual([]);

    await insertCheckout('chk_1', 'PAID', day(-1), 2000);
    await insertCheckout('chk_2', 'EXPIRED', day(-1), 9900);
    await insertCheckout('chk_3', 'PAID', day(-8), 2000);
    await insertCheckout('chk_4', 'PAID', day(-30), 2000);
    const totals = await reader.checkoutTotals(day(-14), day(-7), day(1));
    expect(totals).toHaveLength(3);
    expect(totals).toEqual(
      expect.arrayContaining([
        { current: true, status: 'PAID', currency: 'EUR', count: 1, amount: 2000 },
        { current: true, status: 'EXPIRED', currency: 'EUR', count: 1, amount: 9900 },
        { current: false, status: 'PAID', currency: 'EUR', count: 1, amount: 2000 },
      ]),
    );

    // Limited to some prices (#543): a subscription counts for its current price, else for its
    // checkout's. bsb_b moved to prc_pro; the others keep their checkout's prc_pack.
    await admin.pool.query(
      `update billing_subscriptions set catalog_price_id = 'prc_pro' where id = 'bsb_b'`,
    );
    await expect(reader.revenueBefore(day(-5), ['prc_pro'])).resolves.toEqual([]);
    await expect(reader.revenueBefore(day(-5), ['prc_pack'])).resolves.toEqual([
      { kind: 'SUBSCRIPTION_STARTED', currency: 'EUR', count: 1, mrrChange: 2900 },
    ]);
    expect(
      (await reader.revenueBuckets(day(-5), day(1), 'day', ['prc_pro'])).map((row) => row.kind),
    ).toEqual(['SUBSCRIPTION_STARTED']);
    await expect(reader.payingOrganizations(['prc_pro'])).resolves.toEqual([
      { currency: 'EUR', count: 1 },
    ]);
    await expect(reader.mrrAtRisk(['prc_pack'])).resolves.toEqual([]);
    await expect(reader.mrrAtRisk(['prc_pro'])).resolves.toEqual([
      { currency: 'EUR', amount: 9900 },
    ]);
    await expect(reader.revenueBefore(day(1), [])).resolves.toEqual([]);
    await expect(reader.checkoutTotals(day(-14), day(-7), day(1), ['prc_pro'])).resolves.toEqual(
      [],
    );
  });

  it('keeps the tax handling of a configuration, and none by default (#437)', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    expect((await configurations.active())?.toState()).toMatchObject({
      taxHandling: 'none',
      priceTaxBehavior: null,
    });
    const active = (await configurations.active())!;
    active.setTaxHandling({ taxHandling: 'provider_tax', priceTaxBehavior: 'inclusive' });
    await configurations.save(active);
    expect((await configurations.findById('bpc_a'))?.toState()).toMatchObject({
      taxHandling: 'provider_tax',
      priceTaxBehavior: 'inclusive',
      active: true,
    });
    expect((await configurations.findById('bpc_a'))?.mode).toBe('PAYMENT_PROCESSOR');
    // A row written by the previous release carries neither column: it asks nothing.
    await admin.pool.query(
      `insert into billing_provider_configurations (id, key, provider, external_account_id, livemode,
         api_secret, webhook_secret, active, created_at, deactivated_at)
       values ('bpc_old', 'stripe-old', 'stripe', 'acct_old', false, 'c', 'c', false, now(), now())`,
    );
    expect((await configurations.findById('bpc_old'))?.tax).toEqual({
      taxHandling: 'none',
      priceTaxBehavior: null,
    });
    // The base holds the rule too: prices say how tax applies exactly when tax is handled.
    await expect(
      admin.pool.query(
        `update billing_provider_configurations set tax_handling = 'provider_tax',
           price_tax_behavior = null where id = 'bpc_a'`,
      ),
    ).rejects.toThrow('billing_provider_configurations_tax_check');
    await expect(
      admin.pool.query(
        `update billing_provider_configurations set tax_handling = 'none' where id = 'bpc_a'`,
      ),
    ).rejects.toThrow('billing_provider_configurations_tax_check');
  });

  it('keeps who made a mapping, and the provider prices a mapping replaced (#437)', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    const mappings = new PostgresPriceMappingRepository(db);
    const price = {
      type: 'recurring' as const,
      amount: 3900,
      currency: 'EUR',
      interval: 'month' as const,
      intervalCount: 1,
      active: true,
    };
    const mapping = (
      externalPriceId: string,
      origin: 'CREATED' | 'MANUAL',
      taxBehavior: 'unspecified' | 'exclusive',
      at: Date,
    ) =>
      PriceMapping.create({
        catalogPriceId: 'prc_monthly',
        providerConfigurationId: 'bpc_a',
        externalPriceId,
        origin,
        catalogPrice: price,
        providerPrice: { ...price, taxBehavior },
        requiredTaxBehavior: null,
        now: at,
      });
    // A mapping of the previous release: linked by hand, its tax behaviour never read.
    await admin.pool.query(
      `insert into billing_price_mappings (catalog_price_id, provider_configuration_id,
         external_price_id, created_at)
       values ('prc_old', 'bpc_a', 'price_old', now())`,
    );
    expect((await mappings.find('prc_old', 'bpc_a'))?.toState()).toMatchObject({
      origin: 'MANUAL',
      taxBehavior: null,
    });
    await mappings.saveTaxBehavior('prc_old', 'bpc_a', 'inclusive');
    expect((await mappings.find('prc_old', 'bpc_a'))?.toState().taxBehavior).toBe('inclusive');

    await mappings.put(mapping('price_by_hand', 'MANUAL', 'unspecified', now));
    // Saved again as it is: nothing is retired.
    await mappings.put(mapping('price_by_hand', 'MANUAL', 'unspecified', now));
    const later = new Date(now.getTime() + 60_000);
    await mappings.put(mapping('price_pilo_1', 'CREATED', 'exclusive', later));
    expect((await mappings.find('prc_monthly', 'bpc_a'))?.toState()).toEqual({
      catalogPriceId: 'prc_monthly',
      providerConfigurationId: 'bpc_a',
      externalPriceId: 'price_pilo_1',
      origin: 'CREATED',
      taxBehavior: 'exclusive',
      createdAt: later,
    });
    expect(await mappings.list('bpc_a')).toHaveLength(2);
    // A subscription still billed with the replaced price resolves to its catalog price.
    expect(
      (await mappings.findByExternal('bpc_a', 'price_by_hand')).map((found) => found.toState()),
    ).toEqual([
      {
        catalogPriceId: 'prc_monthly',
        providerConfigurationId: 'bpc_a',
        externalPriceId: 'price_by_hand',
        origin: 'MANUAL',
        taxBehavior: null,
        createdAt: later,
      },
    ]);
    expect(
      (await mappings.findByExternal('bpc_a', 'price_pilo_1')).map(
        (found) => found.toState().origin,
      ),
    ).toEqual(['CREATED']);
    // Back to the first price: the current mapping comes first, a retired one after it.
    await mappings.put(mapping('price_by_hand', 'MANUAL', 'unspecified', later));
    expect(
      (await mappings.findByExternal('bpc_a', 'price_by_hand')).map(
        (found) => found.toState().taxBehavior,
      ),
    ).toEqual(['unspecified', null]);
    expect(await mappings.delete('prc_monthly', 'bpc_a')).toBe(true);
    expect(await mappings.find('prc_monthly', 'bpc_a')).toBeNull();
  });

  it('keeps the provider products Pilo created and the product tax codes (#437)', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    await configurations.activate(configuration('bpc_b'), now);
    const products = new PostgresProviderProductRepository(db);
    const published = (providerConfigurationId: string, catalogProductId = 'prd_pro') => ({
      catalogProductId,
      providerConfigurationId,
      externalProductId: `pilo_${catalogProductId}`,
      createdAt: now,
      updatedAt: now,
    });
    await products.put(published('bpc_a'));
    await products.put(published('bpc_b'));
    await products.put(published('bpc_b', 'prd_pack'));
    const later = new Date(now.getTime() + 60_000);
    await products.put({
      ...published('bpc_a'),
      externalProductId: 'pilo_other',
      updatedAt: later,
    });
    expect(await products.find('prd_pro', 'bpc_a')).toEqual({
      ...published('bpc_a'),
      externalProductId: 'pilo_other',
      updatedAt: later,
    });
    expect(await products.find('prd_pack', 'bpc_a')).toBeNull();
    expect((await products.list('bpc_b')).map((row) => row.catalogProductId).toSorted()).toEqual([
      'prd_pack',
      'prd_pro',
    ]);
    expect(await products.list()).toHaveLength(3);
    expect(
      (await products.listForProduct('prd_pro'))
        .map((row) => row.providerConfigurationId)
        .toSorted(),
    ).toEqual(['bpc_a', 'bpc_b']);

    const codes = new PostgresProductTaxCodeRepository(db);
    const code = (id: string, catalogProductId: string | null, taxCode: string) => ({
      id,
      provider: 'stripe' as const,
      catalogProductId,
      taxCode,
      updatedAt: now,
    });
    await codes.put(code('btc_1', null, 'txcd_10000000'));
    await codes.put(code('btc_2', 'prd_pro', 'txcd_10103001'));
    // One default and one code per product: written again, the row keeps its id.
    await codes.put(code('btc_3', null, 'txcd_10103000'));
    await codes.put(code('btc_4', 'prd_pro', 'txcd_10103100'));
    expect(await codes.find('stripe', null)).toEqual(code('btc_1', null, 'txcd_10103000'));
    expect(await codes.find('stripe', 'prd_pro')).toEqual(
      code('btc_2', 'prd_pro', 'txcd_10103100'),
    );
    expect(await codes.list('stripe')).toHaveLength(2);
    await expect(
      admin.pool.query(
        `insert into billing_product_tax_codes (id, provider, tax_code, updated_at)
         values ('btc_5', 'stripe', 'txcd_10000000', now())`,
      ),
    ).rejects.toThrow('billing_product_tax_codes_default_unique');
    await expect(
      admin.pool.query(
        `insert into billing_product_tax_codes (id, provider, catalog_product_id, tax_code, updated_at)
         values ('btc_6', 'stripe', 'prd_pro', 'txcd_10000000', now())`,
      ),
    ).rejects.toThrow('billing_product_tax_codes_product_unique');
    await codes.delete('stripe', null);
    expect(await codes.find('stripe', null)).toBeNull();
    expect(await codes.find('stripe', 'prd_pro')).not.toBeNull();
  });

  it('shows another application none of what Pilo published, nor its tax codes (#437)', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    const other = 'app_other_tenant';
    await admin.pool.query(
      `insert into applications (id, slug, name) values ($1, 'other', 'Other')`,
      [other],
    );
    const tables = [
      'billing_provider_products',
      'billing_retired_price_mappings',
      'billing_product_tax_codes',
    ];
    const insert = async (applicationId: string, tag: string) => {
      await admin.pool.query(
        `insert into billing_provider_products (application_id, catalog_product_id,
           provider_configuration_id, external_product_id, created_at, updated_at)
         values ($1, $2, 'bpc_a', 'pilo_x', now(), now())`,
        [applicationId, `prd_${tag}`],
      );
      await admin.pool.query(
        `insert into billing_retired_price_mappings (application_id, provider_configuration_id,
           external_price_id, catalog_price_id, origin, retired_at)
         values ($1, 'bpc_a', $2, 'prc_x', 'MANUAL', now())`,
        [applicationId, `price_${tag}`],
      );
      await admin.pool.query(
        `insert into billing_product_tax_codes (id, application_id, provider, tax_code, updated_at)
         values ($2, $1, 'stripe', 'txcd_10000000', now())`,
        [applicationId, `btc_${tag}`],
      );
    };
    await insert(DEFAULT_APPLICATION_ID, 'mine');
    await insert(other, 'theirs');
    // Through the application's role, in its own application: its rows only, read or written.
    const client = await restrictedPool.connect();
    try {
      for (const table of tables) {
        // oxlint-disable-next-line no-await-in-loop
        const { rows } = await client.query(`select application_id from ${table}`);
        expect(rows).toEqual([{ application_id: DEFAULT_APPLICATION_ID }]);
        // oxlint-disable-next-line no-await-in-loop
        const updated = await client.query(
          `delete from ${table} where application_id = $1 returning 1`,
          [other],
        );
        expect(updated.rowCount).toBe(0);
      }
      await expect(
        client.query(
          `insert into billing_product_tax_codes (id, application_id, provider, catalog_product_id,
             tax_code, updated_at)
           values ('btc_forged', $1, 'stripe', 'prd_x', 'txcd_10000000', now())`,
          [other],
        ),
      ).rejects.toThrow(/row-level security/);
      // Without an application, nothing is visible at all: the tables fail closed.
      await client.query(`select set_config('app.application_id', '', false)`);
      for (const table of tables) {
        // oxlint-disable-next-line no-await-in-loop
        expect((await client.query(`select 1 from ${table}`)).rows).toEqual([]);
      }
    } finally {
      await client.query(`select set_config('app.application_id', $1, false)`, [
        DEFAULT_APPLICATION_ID,
      ]);
      client.release();
    }
    // Row level security is forced on the three tables: their owner obeys it too.
    const { rows } = await admin.pool.query(
      `select relname, relrowsecurity, relforcerowsecurity from pg_class
       where relname = any($1) order by relname`,
      [tables],
    );
    expect(rows).toEqual(
      tables
        .toSorted()
        .map((relname) => ({ relname, relrowsecurity: true, relforcerowsecurity: true })),
    );
  });

  it('keeps the catalog product a provider product was imported into, first import wins (#437)', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    await configurations.activate(configuration('bpc_b'), now);
    const imported = new PostgresImportedProductRepository(db);
    const row = (
      providerConfigurationId: string,
      externalProductId: string,
      catalogProductId: string,
    ) => ({ providerConfigurationId, externalProductId, catalogProductId, createdAt: now });
    expect(await imported.claim(row('bpc_a', 'prod_pro', 'prd_1'))).toEqual(
      row('bpc_a', 'prod_pro', 'prd_1'),
    );
    // A second import of the same provider product reads the product the first one recorded.
    expect(
      await imported.claim({
        ...row('bpc_a', 'prod_pro', 'prd_2'),
        createdAt: new Date(now.getTime() + 60_000),
      }),
    ).toEqual(row('bpc_a', 'prod_pro', 'prd_1'));
    // The same provider id in another account is another product.
    await imported.claim(row('bpc_b', 'prod_pro', 'prd_3'));
    await imported.claim(row('bpc_a', 'prod_pack', 'prd_4'));
    expect(await imported.find('bpc_a', 'prod_pro')).toEqual(row('bpc_a', 'prod_pro', 'prd_1'));
    expect(await imported.find('bpc_b', 'prod_pro')).toEqual(row('bpc_b', 'prod_pro', 'prd_3'));
    expect(await imported.find('bpc_a', 'prod_none')).toBeNull();
    expect((await imported.list('bpc_a')).map((found) => found.externalProductId)).toEqual([
      'prod_pack',
      'prod_pro',
    ]);
    await imported.delete('bpc_a', 'prod_pro');
    expect(await imported.find('bpc_a', 'prod_pro')).toBeNull();
    expect(await imported.list('bpc_b')).toHaveLength(1);
    expect(await imported.claim(row('bpc_a', 'prod_pro', 'prd_5'))).toEqual(
      row('bpc_a', 'prod_pro', 'prd_5'),
    );
    await expect(
      admin.pool.query(
        `insert into billing_imported_products (provider_configuration_id, external_product_id,
           catalog_product_id, created_at) values ('bpc_none', 'prod_x', 'prd_x', now())`,
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it('shows another application none of the provider products it imported (#437)', async () => {
    await configurations.activate(configuration('bpc_a'), now);
    const other = 'app_other_tenant';
    await admin.pool.query(
      `insert into applications (id, slug, name) values ($1, 'other', 'Other')`,
      [other],
    );
    const insert = (applicationId: string, tag: string) =>
      admin.pool.query(
        `insert into billing_imported_products (application_id, provider_configuration_id,
           external_product_id, catalog_product_id, created_at)
         values ($1, 'bpc_a', $2, $3, now())`,
        [applicationId, `prod_${tag}`, `prd_${tag}`],
      );
    await insert(DEFAULT_APPLICATION_ID, 'mine');
    await insert(other, 'theirs');
    // Through the repository, as the application's role: its own rows only.
    const imported = new PostgresImportedProductRepository(db);
    expect((await imported.list('bpc_a')).map((row) => row.externalProductId)).toEqual([
      'prod_mine',
    ]);
    expect(await imported.find('bpc_a', 'prod_theirs')).toBeNull();
    await imported.delete('bpc_a', 'prod_theirs');
    const client = await restrictedPool.connect();
    try {
      const updated = await client.query(
        `update billing_imported_products set catalog_product_id = 'prd_stolen'
         where application_id = $1 returning 1`,
        [other],
      );
      expect(updated.rowCount).toBe(0);
      await expect(
        client.query(
          `insert into billing_imported_products (application_id, provider_configuration_id,
             external_product_id, catalog_product_id, created_at)
           values ($1, 'bpc_a', 'prod_forged', 'prd_forged', now())`,
          [other],
        ),
      ).rejects.toThrow(/row-level security/);
      // Without an application, nothing is visible at all: the table fails closed.
      await client.query(`select set_config('app.application_id', '', false)`);
      expect((await client.query('select 1 from billing_imported_products')).rows).toEqual([]);
    } finally {
      await client.query(`select set_config('app.application_id', $1, false)`, [
        DEFAULT_APPLICATION_ID,
      ]);
      client.release();
    }
    // The other application's row is still there, untouched.
    const theirs = await admin.pool.query(
      `select catalog_product_id from billing_imported_products
       where external_product_id = 'prod_theirs'`,
    );
    expect(theirs.rows).toEqual([{ catalog_product_id: 'prd_theirs' }]);
    // Row level security is forced: the table's owner obeys it too.
    const forced = await admin.pool.query(
      `select relrowsecurity, relforcerowsecurity from pg_class
       where relname = 'billing_imported_products'`,
    );
    expect(forced.rows).toEqual([{ relrowsecurity: true, relforcerowsecurity: true }]);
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
