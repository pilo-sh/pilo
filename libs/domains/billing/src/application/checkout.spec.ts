import { describe, expect, it } from 'vitest';
import { CheckoutMismatchError, NotPayableError, PermissionDeniedError } from '../domain/errors.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import { BillingAccess } from './billing-access.js';
import { ConfigureBillingProvider } from './configure-billing-provider.js';
import { CreateCheckout } from './create-checkout.js';
import { GetCheckout } from './get-checkout.js';
import { ProviderAccess } from './provider-access.js';
import { PutPriceMapping } from './put-price-mapping.js';
import { SyncCheckout } from './sync-checkout.js';
import {
  FakeCatalogSales,
  FakeCipher,
  FakeProviderWorld,
  InMemoryBillingSettings,
  InMemoryCatalogPrices,
  InMemoryPeople,
  InMemoryPriceMappings,
  InMemoryProviderConfigurations,
  InMemorySales,
} from './testing.js';
import { UpdateBillingSettings } from './update-billing-settings.js';

const now = new Date('2026-10-05T10:00:00Z');
const clock = () => now;
const PACK = {
  type: 'one_time' as const,
  amount: 2000,
  currency: 'EUR',
  interval: null,
  intervalCount: 1,
  active: true,
};
const SALE = {
  sellable: true as const,
  offerName: '5000 credits',
  revisionId: 'orv_pack_1',
  priceId: 'prc_pack',
  type: 'one_time' as const,
  amount: 2000,
  currency: 'EUR',
};

async function setup() {
  const configurations = new InMemoryProviderConfigurations();
  const world = new FakeProviderWorld();
  world.accounts.set('sk_pilo', 'acct_pilo');
  world.prices.set('price_pack', PACK);
  const cipher = new FakeCipher();
  const providers = new ProviderAccess(configurations, world, cipher);
  const settings = new InMemoryBillingSettings();
  const mappings = new InMemoryPriceMappings();
  const catalogPrices = new InMemoryCatalogPrices();
  catalogPrices.prices.set('prc_pack', PACK);
  const catalog = new FakeCatalogSales();
  catalog.sales.set('prc_pack', SALE);
  const store = new InMemorySales();
  const people = new InMemoryPeople();
  people.people.set('ada', { accountId: 'usr_ada', email: 'ada@x.test', hasAccess: true });
  people.people.set('bob', { accountId: 'usr_bob', email: 'bob@x.test', hasAccess: true });
  people.memberships.set('org_1:usr_ada', ['billing.manage']);
  people.memberships.set('org_1:usr_bob', []);
  const access = new BillingAccess(people, people);
  await new ConfigureBillingProvider(configurations, world, cipher, clock).execute({
    key: 'stripe-main',
    provider: 'stripe',
    apiSecret: 'sk_pilo',
    webhookSecret: 'whsec',
  });
  await new UpdateBillingSettings(settings, clock).execute({
    successUrlTemplate: 'https://app.test/billing/done?checkout={checkoutId}',
    cancelUrlTemplate: 'https://app.test/billing',
  });
  await new PutPriceMapping(providers, mappings, catalogPrices, clock).execute({
    catalogPriceId: 'prc_pack',
    externalPriceId: 'price_pack',
  });
  const configurationId = configurations.rows[0]!.id;
  const sync = new SyncCheckout({ configurations, registry: world, cipher, store, catalog, clock });
  return {
    world,
    store,
    catalog,
    mappings,
    create: new CreateCheckout({
      access,
      providers,
      settings,
      mappings,
      catalog,
      store,
      clock,
    }),
    get: new GetCheckout(access, store),
    // A provider event about a session, as the inbox keeps it.
    event: (
      sessionId: string,
      kind: 'CHECKOUT_UPDATED' | 'CHECKOUT_PAYMENT_FAILED' = 'CHECKOUT_UPDATED',
    ) =>
      sync.execute(
        WebhookEvent.receive({
          id: 'bwe_x',
          providerConfigurationId: configurationId,
          externalEventId: `evt_${Math.random()}`,
          type: 'provider.event',
          kind,
          externalObjectId: sessionId,
          now,
        }),
      ),
  };
}

const buy = { sessionToken: 'ada', organizationId: 'org_1', priceId: 'prc_pack' };

describe('one-time checkout (D2)', () => {
  it('grants one purchase from a confirmed payment only, whatever the events', async () => {
    const context = await setup();
    const checkout = await context.create.execute(buy);
    const state = checkout.toState();
    expect(state).toMatchObject({
      status: 'PENDING',
      externalSessionId: 'cs_1',
      url: 'https://pay.example.test/cs_1',
      offerRevisionId: 'orv_pack_1',
      externalPriceId: 'price_pack',
      amount: 2000,
      currency: 'EUR',
    });
    expect(context.world.successUrls).toEqual([
      `https://app.test/billing/done?checkout=${checkout.id}`,
    ]);
    // The return page reads the checkout: nothing is granted.
    await context.get.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      checkoutId: checkout.id,
    });
    // A finished but unpaid session grants nothing.
    await context.event('cs_1');
    expect(context.store.checkouts.get(checkout.id)?.status).toBe('PENDING');
    expect(context.catalog.recorded.size).toBe(0);

    context.world.pay('cs_1');
    await context.event('cs_1');
    // Retries and other events about the same payment change nothing.
    await context.event('cs_1');
    await context.event('cs_1');
    expect(context.store.checkouts.get(checkout.id)).toMatchObject({
      status: 'PAID',
      externalPaymentId: 'pi_cs_1',
    });
    expect([...context.store.purchases.values()]).toEqual([
      expect.objectContaining({
        checkoutId: checkout.id,
        catalogPurchaseId: expect.stringMatching(/^pur_/),
      }),
    ]);
    expect([...context.catalog.recorded.values()]).toEqual([
      expect.objectContaining({ revisionId: 'orv_pack_1', priceId: 'prc_pack', quantity: 1 }),
    ]);
  });

  it('completes a purchase interrupted before its link, without a second one', async () => {
    const context = await setup();
    const checkout = await context.create.execute(buy);
    context.world.pay('cs_1');
    await context.event('cs_1');
    // A crash after the catalog recorded it, before billing linked it.
    const [purchase] = [...context.store.purchases.values()];
    purchase!.catalogPurchaseId = null;
    await context.event('cs_1');
    expect(context.catalog.recorded.size).toBe(1);
    expect(context.store.purchases.get(purchase!.id)?.catalogPurchaseId).toBe(
      `pur_${purchase!.id}`,
    );
    expect(checkout.id).toBeDefined();
  });

  it('sells two paid checkouts as two purchases, and keeps the snapshot', async () => {
    const context = await setup();
    await context.create.execute(buy);
    // The catalog changes after the first checkout: the first keeps what it sold.
    context.catalog.sales.set('prc_pack', { ...SALE, revisionId: 'orv_pack_2' });
    await context.create.execute(buy);
    context.world.pay('cs_1');
    context.world.pay('cs_2');
    await context.event('cs_1');
    await context.event('cs_2');
    expect([...context.catalog.recorded.values()].map((record) => record.revisionId)).toEqual([
      'orv_pack_1',
      'orv_pack_2',
    ]);
    // One customer at the provider for the organization.
    expect(context.world.customers).toHaveLength(1);
  });

  it('grants nothing when the provider says something else than the sale', async () => {
    const context = await setup();
    await context.create.execute(buy);
    context.world.pay('cs_1');
    context.world.sessions.get('cs_1')!.amountTotal = 1;
    await expect(context.event('cs_1')).rejects.toThrow(CheckoutMismatchError);
    expect(context.catalog.recorded.size).toBe(0);
    expect(context.store.purchases.size).toBe(0);
  });

  it('records failed and expired payments, and ignores unknown sessions', async () => {
    const context = await setup();
    const failed = await context.create.execute(buy);
    await context.event('cs_1', 'CHECKOUT_PAYMENT_FAILED');
    expect(context.store.checkouts.get(failed.id)?.status).toBe('FAILED');
    const expired = await context.create.execute(buy);
    context.world.sessions.get('cs_2')!.sessionStatus = 'expired';
    await context.event('cs_2');
    expect(context.store.checkouts.get(expired.id)?.status).toBe('EXPIRED');
    await expect(context.event('cs_unknown')).resolves.toBeUndefined();
  });

  it('only sells mapped one-time prices, to billing managers', async () => {
    const context = await setup();
    await expect(context.create.execute({ ...buy, sessionToken: 'bob' })).rejects.toThrow(
      PermissionDeniedError,
    );
    await expect(context.create.execute({ ...buy, priceId: 'prc_none' })).rejects.toThrow(
      new NotPayableError('PRICE_NOT_FOUND'),
    );
    context.catalog.sales.set('prc_plan', { ...SALE, priceId: 'prc_plan', type: 'recurring' });
    await expect(context.create.execute({ ...buy, priceId: 'prc_plan' })).rejects.toThrow(
      new NotPayableError('SUBSCRIPTIONS_NOT_SUPPORTED_YET'),
    );
    context.catalog.sales.set('prc_other', { ...SALE, priceId: 'prc_other' });
    await expect(context.create.execute({ ...buy, priceId: 'prc_other' })).rejects.toThrow(
      new NotPayableError('PRICE_NOT_MAPPED'),
    );
    expect(context.store.checkouts.size).toBe(0);
  });
});
