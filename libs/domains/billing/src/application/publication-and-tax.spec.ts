import { describe, expect, it } from 'vitest';
import type { TaxHandling, WebhookEventKind } from '../domain/billing.types.js';
import {
  BillingInvalidError,
  BillingNotConfiguredError,
  CatalogPriceNotFoundError,
  CatalogProductNotFoundError,
  ChangeNotAllowedError,
  CheckoutMismatchError,
  NotPayableError,
  PriceMismatchError,
  PriceNotPublishableError,
  PriceNotRepresentableError,
  PriceTaxBehaviorMismatchError,
  ProductTaxCodeInvalidError,
  ProductTaxCodeRequiredError,
  ProviderCredentialsInsufficientError,
  ProviderObjectConflictError,
  ProviderUnavailableError,
  TaxBehaviorConflictError,
  TaxNotConfiguredAtProviderError,
} from '../domain/errors.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import { BillingAccess } from './billing-access.js';
import { SYNC_PROVIDER_PRODUCT_JOB } from './billing.constants.js';
import type { PublishableProduct } from './billing.types.js';
import { ChangeSubscriptionPlan } from './change-subscription-plan.js';
import { ConfigureBillingProvider } from './configure-billing-provider.js';
import { CreateCheckout } from './create-checkout.js';
import { DisconnectBillingProvider } from './disconnect-billing-provider.js';
import { ListPriceMappings } from './list-price-mappings.js';
import { ProductTaxCodes } from './product-tax-codes.js';
import { ProviderAccess } from './provider-access.js';
import { providerPlan } from './provider-plan.js';
import { PublishCatalogPrices } from './publish-catalog-prices.js';
import { PutPriceMapping } from './put-price-mapping.js';
import { SubscriptionLifecycle } from './subscription-lifecycle.js';
import { SyncCheckout } from './sync-checkout.js';
import { RequestProviderProductSync, SyncProviderProduct } from './sync-provider-product.js';
import { SyncSubscription } from './sync-subscription.js';
import { TaxHandlingSettings } from './tax-handling.js';
import {
  FakeCatalogSales,
  FakeCipher,
  FakeProviderWorld,
  InMemoryBillingSettings,
  InMemoryCatalogPrices,
  InMemoryCatalogProducts,
  InMemoryCatalogPublications,
  InMemoryCheckoutLinks,
  InMemoryDiscounts,
  InMemoryPeople,
  InMemoryPriceMappings,
  InMemoryProductTaxCodes,
  InMemoryProviderConfigurations,
  InMemoryProviderProducts,
  InMemorySales,
  RecordingQueue,
} from './testing.js';
import { UpdateBillingSettings } from './update-billing-settings.js';

const now = new Date('2026-12-10T10:00:00Z');
let current = now;
const clock = () => current;
const MONTHLY = {
  type: 'recurring' as const,
  amount: 3900,
  currency: 'EUR',
  interval: 'month' as const,
  intervalCount: 1,
  active: true,
};
const YEARLY = { ...MONTHLY, amount: 39_000, interval: 'year' as const };
const PACK = {
  type: 'one_time' as const,
  amount: 2000,
  currency: 'EUR',
  interval: null,
  intervalCount: 1,
  active: true,
};
const SAAS = 'txcd_10103001';
const FIRST = { start: now, end: new Date('2027-01-10T10:00:00Z') };
const SECOND = { start: FIRST.end, end: new Date('2027-02-10T10:00:00Z') };

// A catalog of two products: Pro (monthly, yearly, and a monthly price no longer offered) and a
// credit pack; and an instance connected to its provider, nothing mapped yet.
async function setup() {
  current = now;
  const configurations = new InMemoryProviderConfigurations();
  const world = new FakeProviderWorld();
  world.accounts.set('sk_acme', 'acct_acme').set('sk_other', 'acct_other');
  const cipher = new FakeCipher();
  const access = new ProviderAccess(configurations, world, cipher);
  const mappings = new InMemoryPriceMappings();
  const products = new InMemoryProviderProducts();
  const taxCodes = new InMemoryProductTaxCodes();
  const catalog = new InMemoryCatalogPublications();
  const pro: PublishableProduct = {
    productId: 'prd_pro',
    name: 'Pro',
    description: 'Everything in Pro',
    active: true,
    prices: [
      { priceId: 'prc_monthly', ...MONTHLY },
      { priceId: 'prc_yearly', ...YEARLY },
      { priceId: 'prc_old', ...MONTHLY, amount: 2900, active: false },
    ],
  };
  const pack: PublishableProduct = {
    productId: 'prd_pack',
    name: '5000 credits',
    description: null,
    active: true,
    prices: [{ priceId: 'prc_pack', ...PACK }],
  };
  catalog.rows.push(pro, pack);
  const catalogPrices = new InMemoryCatalogPrices();
  for (const price of [...pro.prices, ...pack.prices]) {
    const { priceId, ...comparable } = price;
    catalogPrices.prices.set(priceId, comparable);
  }
  const catalogProducts = new InMemoryCatalogProducts();
  catalogProducts.ids.add('prd_pro').add('prd_pack');
  const queue = new RecordingQueue();
  const connect = (apiSecret: string, key: string) =>
    new ConfigureBillingProvider(configurations, world, cipher, clock).execute({
      key,
      provider: 'stripe',
      apiSecret,
      webhookSecret: 'whsec',
    });
  await connect('sk_acme', 'stripe-main');
  const stores = { mappings, products, taxCodes };

  // Selling: an organization's billing manager buys through the active configuration.
  const sales = new FakeCatalogSales();
  sales.sales
    .set('prc_monthly', {
      sellable: true,
      productId: 'prd_pro',
      productName: 'Pro',
      revisionId: 'prv_pro_1',
      priceId: 'prc_monthly',
      ...MONTHLY,
      trialDays: null,
    })
    .set('prc_pack', {
      sellable: true,
      productId: 'prd_pack',
      productName: '5000 credits',
      revisionId: 'prv_pack_1',
      priceId: 'prc_pack',
      ...PACK,
      trialDays: null,
    });
  const discounts = new InMemoryDiscounts();
  const store = new InMemorySales(discounts);
  const people = new InMemoryPeople();
  people.people.set('ada', { accountId: 'usr_ada', email: 'ada@x.test', hasAccess: true });
  people.memberships.set('org_1:usr_ada', ['billing.manage']);
  const billingAccess = new BillingAccess(people, people);
  const settings = new InMemoryBillingSettings();
  await new UpdateBillingSettings(settings, clock).execute({
    successUrlTemplate: 'https://app.test/done?checkout={checkoutId}',
    cancelUrlTemplate: 'https://app.test/billing',
  });
  const lifecycle = new SubscriptionLifecycle({ store, catalog: sales, queue, settings, clock });
  const syncCheckout = new SyncCheckout({
    configurations,
    registry: world,
    cipher,
    store,
    catalog: sales,
    lifecycle,
    prices: catalogPrices,
    discounts,
    clock,
  });
  const syncSubscription = new SyncSubscription({
    configurations,
    registry: world,
    cipher,
    store,
    lifecycle,
    mappings,
    prices: catalogPrices,
    clock,
  });
  const event = (externalObjectId: string, kind: WebhookEventKind) =>
    WebhookEvent.receive({
      id: 'bwe_x',
      providerConfigurationId: configurations.rows.find((row) => row.active)!.id,
      externalEventId: `evt_${Math.random()}`,
      type: 'provider.event',
      kind,
      externalObjectId,
      now: current,
    });
  return {
    world,
    configurations,
    mappings,
    products,
    taxCodes,
    catalog,
    pro,
    pack,
    queue,
    store,
    connect,
    configuration: () => configurations.rows.find((row) => row.active)!,
    publish: new PublishCatalogPrices({ access, catalog, ...stores, clock }),
    link: new PutPriceMapping(access, mappings, catalogPrices, clock),
    list: new ListPriceMappings(configurations, mappings),
    tax: new TaxHandlingSettings({ access, configurations, catalog, ...stores, clock }),
    codes: new ProductTaxCodes({
      access,
      taxCodes,
      products,
      catalog: catalogProducts,
      queue,
      clock,
    }),
    requestSync: new RequestProviderProductSync(products, queue),
    sync: new SyncProviderProduct({
      configurations,
      registry: world,
      cipher,
      catalog,
      ...stores,
    }),
    disconnect: new DisconnectBillingProvider(configurations, clock),
    checkout: new CreateCheckout({
      access: billingAccess,
      providers: access,
      settings,
      mappings,
      catalog: sales,
      store,
      discounts,
      links: new InMemoryCheckoutLinks(),
      clock,
    }),
    change: new ChangeSubscriptionPlan({
      access: billingAccess,
      configurations,
      registry: world,
      cipher,
      mappings,
      catalog: sales,
      store,
      queue,
      clock,
    }),
    sales,
    settings: new UpdateBillingSettings(settings, clock),
    paid: (sessionId: string) => syncCheckout.execute(event(sessionId, 'CHECKOUT_UPDATED')),
    renewed: (subscriptionId: string) =>
      syncSubscription.fromEvent(event(subscriptionId, 'SUBSCRIPTION_UPDATED')),
  };
}

type Context = Awaited<ReturnType<typeof setup>>;
const buy = { sessionToken: 'ada', organizationId: 'org_1' };
const journal = (context: Context) =>
  [...context.store.revenue.values()].map((entry) => [
    entry.kind,
    entry.collected,
    entry.tax,
    entry.mrrChange,
  ]);

describe('publishing a catalog price to the provider (#437)', () => {
  it('creates the product and the price, then records the mapping as its own', async () => {
    const context = await setup();
    const mapping = await context.publish.price({ catalogPriceId: 'prc_monthly' });
    expect(mapping.toState()).toEqual({
      catalogPriceId: 'prc_monthly',
      providerConfigurationId: context.configuration().id,
      externalPriceId: 'price_pilo_1',
      origin: 'CREATED',
      taxBehavior: 'unspecified',
      createdAt: now,
    });
    expect(context.world.publications).toEqual([
      {
        catalogProductId: 'prd_pro',
        catalogPriceId: 'prc_monthly',
        name: 'Pro',
        description: 'Everything in Pro',
        taxCode: null,
        price: MONTHLY,
        taxBehavior: 'unspecified',
      },
    ]);
    expect(context.products.rows).toEqual([
      {
        catalogProductId: 'prd_pro',
        providerConfigurationId: context.configuration().id,
        externalProductId: 'prod_prd_pro',
        createdAt: now,
        updatedAt: now,
      },
    ]);
    // Through the comparison of the manual link: the provider's price was read back.
    expect(context.world.priceReads).toEqual(['price_pilo_1']);
    expect((await context.list.execute()).map((item) => item.toState().origin)).toEqual([
      'CREATED',
    ]);
  });

  it('changes nothing when repeated, and asks nothing more of the provider', async () => {
    const context = await setup();
    const first = await context.publish.price({ catalogPriceId: 'prc_monthly' });
    current = new Date(now.getTime() + 60_000);
    const second = await context.publish.price({ catalogPriceId: 'prc_monthly' });
    expect(second.toState()).toEqual(first.toState());
    expect(context.world.publications).toHaveLength(1);
    expect(context.world.productCreations).toBe(1);
    expect(context.world.priceCreations).toBe(1);
    expect(context.mappings.rows).toHaveLength(1);
  });

  it('completes a publication that stopped halfway, without a second product or price', async () => {
    const context = await setup();
    // The product was created, then the provider failed before the price.
    context.world.failPriceCreations = 1;
    await expect(context.publish.price({ catalogPriceId: 'prc_monthly' })).rejects.toBeInstanceOf(
      ProviderUnavailableError,
    );
    expect(context.world.products.size).toBe(1);
    expect(context.mappings.rows).toEqual([]);
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    expect(context.world.productCreations).toBe(1);
    expect(context.world.priceCreations).toBe(1);
    expect(context.mappings.rows).toHaveLength(1);

    // The price was created too, but its mapping was never recorded: found again.
    context.mappings.rows.length = 0;
    context.products.rows.length = 0;
    const again = await context.publish.price({ catalogPriceId: 'prc_monthly' });
    expect(again.toState().externalPriceId).toBe('price_pilo_1');
    expect(context.world.productCreations).toBe(1);
    expect(context.world.priceCreations).toBe(1);
  });

  it('gives one provider product to the prices of one catalog product', async () => {
    const context = await setup();
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    await context.publish.price({ catalogPriceId: 'prc_yearly' });
    expect(context.world.productCreations).toBe(1);
    expect([...context.world.createdPrices.values()]).toEqual([
      { catalogPriceId: 'prc_monthly', externalProductId: 'prod_prd_pro' },
      { catalogPriceId: 'prc_yearly', externalProductId: 'prod_prd_pro' },
    ]);
  });

  it('publishes every active price of a product, in one action', async () => {
    const context = await setup();
    const report = await context.publish.all({ productId: 'prd_pro' });
    // The price the catalog no longer offers is not published.
    expect(report.items.map((item) => [item.catalogPriceId, item.outcome])).toEqual([
      ['prc_monthly', 'PUBLISHED'],
      ['prc_yearly', 'PUBLISHED'],
    ]);
    expect(context.mappings.rows.map((row) => row.catalogPriceId)).toEqual([
      'prc_monthly',
      'prc_yearly',
    ]);
    await expect(context.publish.all({ productId: 'prd_unknown' })).rejects.toBeInstanceOf(
      CatalogProductNotFoundError,
    );
  });

  it('publishes the whole catalog, leaving what is linked, published or failing as it is', async () => {
    const context = await setup();
    context.world.prices.set('price_by_hand', PACK);
    await context.link.execute({ catalogPriceId: 'prc_pack', externalPriceId: 'price_by_hand' });
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    // Stripe bills every three years at most: the yearly price becomes one it cannot hold.
    context.pro.prices[1] = { priceId: 'prc_yearly', ...YEARLY, intervalCount: 5 };
    const report = await context.publish.all({});
    expect(
      report.items.map((item) => [item.catalogPriceId, item.outcome, item.reason, item.error]),
    ).toEqual([
      ['prc_monthly', 'UNCHANGED', null, null],
      ['prc_yearly', 'FAILED', null, new PriceNotRepresentableError('intervalCount')],
      ['prc_pack', 'SKIPPED', 'LINKED_MANUALLY', null],
    ]);
    // The linked price keeps its mapping, and the provider was asked nothing about it.
    expect(report.items[2]?.mapping?.toState()).toMatchObject({
      externalPriceId: 'price_by_hand',
      origin: 'MANUAL',
    });
    expect(context.world.publications.map((item) => item.catalogPriceId)).toEqual([
      'prc_monthly',
      'prc_yearly',
    ]);
    // A product no longer offered is not published either.
    context.pack.active = false;
    context.mappings.rows.length = 0;
    context.pro.prices[1] = { priceId: 'prc_yearly', ...YEARLY };
    expect(
      (await context.publish.all({})).items.map((item) => [item.catalogPriceId, item.outcome]),
    ).toEqual([
      ['prc_monthly', 'PUBLISHED'],
      ['prc_yearly', 'PUBLISHED'],
    ]);
  });

  it('stops a batch on a key lacking rights, or a provider out of reach', async () => {
    const context = await setup();
    context.world.missingPermissions.set('sk_acme', ['products']);
    await expect(context.publish.all({})).rejects.toEqual(
      new ProviderCredentialsInsufficientError(['products']),
    );
    await expect(context.publish.price({ catalogPriceId: 'prc_monthly' })).rejects.toEqual(
      new ProviderCredentialsInsufficientError(['products']),
    );
    context.world.missingPermissions.set('sk_acme', ['prices']);
    await expect(context.publish.price({ catalogPriceId: 'prc_monthly' })).rejects.toEqual(
      new ProviderCredentialsInsufficientError(['prices']),
    );
    context.world.missingPermissions.clear();
    context.world.unavailable = true;
    await expect(context.publish.all({})).rejects.toBeInstanceOf(ProviderUnavailableError);
    expect(context.mappings.rows).toEqual([]);
  });

  it('records no mapping when the provider says something else than the catalog', async () => {
    const context = await setup();
    // The provider answers a price of another amount than the one asked for.
    context.world.createdPriceOverride = { amount: 4900 };
    const failure = await context.publish
      .price({ catalogPriceId: 'prc_monthly' })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(PriceMismatchError);
    expect((failure as PriceMismatchError).differences).toEqual([
      { field: 'amount', catalog: 3900, provider: 4900 },
    ]);
    expect(context.mappings.rows).toEqual([]);
    expect((await context.publish.all({ productId: 'prd_pro' })).items[0]).toMatchObject({
      outcome: 'FAILED',
      mapping: null,
      error: expect.any(PriceMismatchError),
    });
  });

  it('refuses a price that is unknown, not offered, linked by hand or in conflict', async () => {
    const context = await setup();
    await expect(context.publish.price({ catalogPriceId: 'prc_none' })).rejects.toBeInstanceOf(
      CatalogPriceNotFoundError,
    );
    await expect(context.publish.price({ catalogPriceId: 'prc_old' })).rejects.toEqual(
      new PriceNotPublishableError('INACTIVE'),
    );
    context.world.prices.set('price_by_hand', MONTHLY);
    await context.link.execute({ catalogPriceId: 'prc_monthly', externalPriceId: 'price_by_hand' });
    await expect(context.publish.price({ catalogPriceId: 'prc_monthly' })).rejects.toEqual(
      new PriceNotPublishableError('LINKED_MANUALLY'),
    );
    // A product that is not Pilo's sits under the id Pilo derives.
    context.world.products.set('prod_prd_pack', {
      catalogProductId: 'someone_else',
      name: 'Theirs',
      description: null,
      taxCode: null,
      active: true,
    });
    await expect(context.publish.price({ catalogPriceId: 'prc_pack' })).rejects.toEqual(
      new ProviderObjectConflictError('product'),
    );
    expect(context.world.products.get('prod_prd_pack')?.name).toBe('Theirs');
    expect(context.world.publications.map((item) => item.catalogPriceId)).toEqual(['prc_pack']);
  });

  it('needs a connected provider', async () => {
    const context = await setup();
    await context.disconnect.execute();
    await expect(context.publish.price({ catalogPriceId: 'prc_monthly' })).rejects.toBeInstanceOf(
      BillingNotConfiguredError,
    );
    await expect(context.publish.all({})).rejects.toBeInstanceOf(BillingNotConfiguredError);
  });
});

describe('linking a provider price by hand', () => {
  it('works as before: compared, recorded as the admin’s, whatever it says of tax', async () => {
    const context = await setup();
    context.world.prices.set('price_by_hand', { ...MONTHLY, taxBehavior: 'inclusive' });
    const mapping = await context.link.execute({
      catalogPriceId: 'prc_monthly',
      externalPriceId: 'price_by_hand',
    });
    expect(mapping.toState()).toEqual({
      catalogPriceId: 'prc_monthly',
      providerConfigurationId: context.configuration().id,
      externalPriceId: 'price_by_hand',
      origin: 'MANUAL',
      taxBehavior: 'inclusive',
      createdAt: now,
    });
    // Nothing was created at the provider.
    expect(context.world.publications).toEqual([]);
    context.world.prices.set('price_other', YEARLY);
    await expect(
      context.link.execute({ catalogPriceId: 'prc_monthly', externalPriceId: 'price_other' }),
    ).rejects.toBeInstanceOf(PriceMismatchError);
  });

  it('with a tax handling, requires the tax behaviour the configuration sells with', async () => {
    const context = await setup();
    await context.tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' });
    context.world.prices.set('price_plain', MONTHLY);
    await expect(
      context.link.execute({ catalogPriceId: 'prc_monthly', externalPriceId: 'price_plain' }),
    ).rejects.toEqual(new PriceTaxBehaviorMismatchError('exclusive', 'unspecified'));
    context.world.prices.set('price_exclusive', { ...MONTHLY, taxBehavior: 'exclusive' });
    await expect(
      context.link.execute({ catalogPriceId: 'prc_monthly', externalPriceId: 'price_exclusive' }),
    ).resolves.toBeDefined();
  });
});

describe('following the catalog at the provider', () => {
  it('asks for a sync only for a product Pilo published', async () => {
    const context = await setup();
    await context.requestSync.execute({ catalogProductId: 'prd_pro' });
    expect(context.queue.jobs).toEqual([]);
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    await context.requestSync.execute({ catalogProductId: 'prd_pro' });
    expect(context.queue.jobs).toEqual([
      { name: SYNC_PROVIDER_PRODUCT_JOB.name, data: { catalogProductId: 'prd_pro' } },
    ]);
  });

  it('brings the product to the catalog’s name, description and availability', async () => {
    const context = await setup();
    await context.publish.all({ productId: 'prd_pro' });
    context.pro.name = 'Pro (2027)';
    context.pro.description = null;
    await context.sync.execute({ catalogProductId: 'prd_pro' });
    expect(context.world.products.get('prod_prd_pro')).toMatchObject({
      name: 'Pro (2027)',
      description: null,
      active: true,
    });
    context.pro.active = false;
    await context.sync.execute({ catalogProductId: 'prd_pro' });
    expect(context.world.products.get('prod_prd_pro')?.active).toBe(false);
    // Repeated, late or out of order: it reads the catalog again and converges.
    context.pro.active = true;
    await context.sync.execute({ catalogProductId: 'prd_pro' });
    await context.sync.execute({ catalogProductId: 'prd_pro' });
    expect(context.world.products.get('prod_prd_pro')?.active).toBe(true);
  });

  it('withdraws a price Pilo created once the catalog stops offering it, and offers it again', async () => {
    const context = await setup();
    await context.publish.all({ productId: 'prd_pro' });
    context.pro.prices[0]!.active = false;
    await context.sync.execute({ catalogProductId: 'prd_pro' });
    expect(context.world.prices.get('price_pilo_1')?.active).toBe(false);
    expect(context.world.prices.get('price_pilo_2')?.active).toBe(true);
    // Its mapping stays: subscriptions billed with it keep resolving.
    expect(context.mappings.rows).toHaveLength(2);
    context.pro.prices[0]!.active = true;
    await context.sync.execute({ catalogProductId: 'prd_pro' });
    expect(context.world.prices.get('price_pilo_1')?.active).toBe(true);
  });

  it('never changes a price the admin linked by hand', async () => {
    const context = await setup();
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    context.world.prices.set('price_by_hand', YEARLY);
    await context.link.execute({ catalogPriceId: 'prc_yearly', externalPriceId: 'price_by_hand' });
    context.pro.prices[1]!.active = false;
    await context.sync.execute({ catalogProductId: 'prd_pro' });
    expect(context.world.prices.get('price_by_hand')?.active).toBe(true);
    expect(context.world.priceActivations.map((item) => item.externalPriceId)).toEqual([
      'price_pilo_1',
    ]);
  });

  it('withdraws the product of a catalog product that is gone, and skips a retired account', async () => {
    const context = await setup();
    await context.publish.price({ catalogPriceId: 'prc_pack' });
    context.catalog.rows.splice(1, 1);
    await context.sync.execute({ catalogProductId: 'prd_pack' });
    expect(context.world.products.get('prod_prd_pack')).toMatchObject({
      name: '5000 credits',
      active: false,
    });
    // A product Pilo never published: nothing is asked.
    await context.sync.execute({ catalogProductId: 'prd_pro' });
    const retired = context.configuration();
    retired.active = false;
    retired.retiredAt = now;
    retired.apiSecret = null;
    retired.webhookSecret = null;
    context.world.productUpdates.length = 0;
    await context.sync.execute({ catalogProductId: 'prd_pack' });
    expect(context.world.productUpdates).toEqual([]);
  });

  it('follows the product in every account that still serves customers', async () => {
    const context = await setup();
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    await context.connect('sk_other', 'stripe-next');
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    expect(context.products.rows.map((row) => row.providerConfigurationId)).toEqual(
      context.configurations.rows.map((row) => row.id),
    );
    context.pro.name = 'Pro max';
    await context.sync.execute({ catalogProductId: 'prd_pro' });
    expect(context.world.productUpdates).toHaveLength(2);
  });
});

describe('tax handling of a provider configuration (#437)', () => {
  it('starts at none, for every configuration', async () => {
    const context = await setup();
    expect(await context.tax.get()).toEqual({
      providerConfigurationId: context.configuration().id,
      taxHandling: 'none',
      priceTaxBehavior: null,
      provider: { state: 'READY', missing: [] },
      conflictingPriceIds: [],
    });
    await context.tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' });
    // Another account has its own tax set-up: it starts at none again.
    await context.connect('sk_other', 'stripe-next');
    expect(await context.tax.get()).toMatchObject({ taxHandling: 'none', priceTaxBehavior: null });
    expect(context.configurations.rows[0]).toMatchObject({
      taxHandling: 'provider_tax',
      priceTaxBehavior: 'exclusive',
    });
  });

  it('says who sells: the provider only as merchant of record', async () => {
    const context = await setup();
    const mode = async () => (await context.configurations.active())!.mode;
    expect(await mode()).toBe('PAYMENT_PROCESSOR');
    await context.tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'inclusive' });
    expect(await mode()).toBe('PAYMENT_PROCESSOR');
    await context.tax.set({ taxHandling: 'merchant_of_record', priceTaxBehavior: 'inclusive' });
    expect(await mode()).toBe('MERCHANT_OF_RECORD');
  });

  it('refuses provider_tax when the provider says tax is not set up, or cannot be asked', async () => {
    const context = await setup();
    context.world.taxStatus = { state: 'NOT_CONFIGURED', missing: ['head_office'] };
    const input = { taxHandling: 'provider_tax' as const, priceTaxBehavior: 'exclusive' as const };
    await expect(context.tax.set(input)).rejects.toEqual(
      new TaxNotConfiguredAtProviderError(['head_office']),
    );
    expect((await context.tax.get()).provider).toEqual({
      state: 'NOT_CONFIGURED',
      missing: ['head_office'],
    });
    context.world.taxStatus = { state: 'READY', missing: [] };
    context.world.missingPermissions.set('sk_acme', ['tax_settings']);
    await expect(context.tax.set(input)).rejects.toEqual(
      new ProviderCredentialsInsufficientError(['tax_settings']),
    );
    context.world.missingPermissions.clear();
    context.world.unavailable = true;
    await expect(context.tax.set(input)).rejects.toBeInstanceOf(ProviderUnavailableError);
    expect(context.configuration()).toMatchObject({ taxHandling: 'none', priceTaxBehavior: null });
    // Reading never fails for it: the status is unknown.
    expect((await context.tax.get()).provider).toEqual({ state: 'UNKNOWN', missing: [] });
    context.world.unavailable = false;
    await context.tax.set(input);
    expect(context.configuration()).toMatchObject(input);
    // A provider that cannot tell does not block the setting.
    context.world.taxStatus = { state: 'UNKNOWN', missing: [] };
    await expect(
      context.tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' }),
    ).resolves.toMatchObject({ taxHandling: 'provider_tax' });
  });

  it('asks nothing of the tax set-up for none and merchant_of_record', async () => {
    const context = await setup();
    context.world.taxStatus = { state: 'NOT_CONFIGURED', missing: ['head_office'] };
    context.world.missingPermissions.set('sk_acme', ['tax_settings']);
    await expect(
      context.tax.set({ taxHandling: 'merchant_of_record', priceTaxBehavior: 'exclusive' }),
    ).resolves.toMatchObject({ taxHandling: 'merchant_of_record' });
    await expect(context.tax.set({ taxHandling: 'none' })).resolves.toMatchObject({
      taxHandling: 'none',
      priceTaxBehavior: null,
    });
  });

  it('requires the tax behaviour of prices with a handling, and none without', async () => {
    const context = await setup();
    await expect(context.tax.set({ taxHandling: 'provider_tax' })).rejects.toBeInstanceOf(
      BillingInvalidError,
    );
    await expect(
      context.tax.set({ taxHandling: 'merchant_of_record', priceTaxBehavior: null }),
    ).rejects.toBeInstanceOf(BillingInvalidError);
    await expect(
      context.tax.set({ taxHandling: 'none', priceTaxBehavior: 'exclusive' }),
    ).rejects.toBeInstanceOf(BillingInvalidError);
    await expect(
      context.tax.set({ taxHandling: 'vat' as TaxHandling, priceTaxBehavior: 'exclusive' }),
    ).rejects.toBeInstanceOf(BillingInvalidError);
  });

  it('publishes prices with the tax behaviour of the handling', async () => {
    const context = await setup();
    await context.tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'inclusive' });
    const mapping = await context.publish.price({ catalogPriceId: 'prc_monthly' });
    expect(context.world.publications[0]?.taxBehavior).toBe('inclusive');
    expect(mapping.toState().taxBehavior).toBe('inclusive');
  });

  it('refuses a change that mapped prices contradict, unless they are published again', async () => {
    const context = await setup();
    // One price Pilo published without tax, one the admin linked without tax.
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    context.world.prices.set('price_by_hand', PACK);
    await context.link.execute({ catalogPriceId: 'prc_pack', externalPriceId: 'price_by_hand' });
    const input = { taxHandling: 'provider_tax' as const, priceTaxBehavior: 'exclusive' as const };
    await expect(context.tax.set(input)).rejects.toEqual(
      new TaxBehaviorConflictError(['prc_monthly', 'prc_pack']),
    );
    expect(context.configuration().taxHandling).toBe('none');
    expect(context.world.publications).toHaveLength(1);

    current = new Date(now.getTime() + 60_000);
    const view = await context.tax.set({ ...input, republish: true });
    expect(view).toMatchObject({ ...input, conflictingPriceIds: [] });
    expect(
      context.mappings.rows.map((row) => [row.catalogPriceId, row.origin, row.taxBehavior]),
    ).toEqual([
      ['prc_monthly', 'CREATED', 'exclusive'],
      ['prc_pack', 'CREATED', 'exclusive'],
    ]);
    // The price Pilo had created is withdrawn; the admin's is left untouched.
    expect(context.world.prices.get('price_pilo_1')?.active).toBe(false);
    expect(context.world.prices.get('price_by_hand')).toEqual(PACK);
    expect(context.world.priceActivations).toEqual([
      { externalPriceId: 'price_pilo_1', catalogPriceId: 'prc_monthly', active: false },
    ]);
    // One product per catalog product still.
    expect(context.world.productCreations).toBe(2);
  });

  it('keeps the prices it replaced for the subscriptions billed with them', async () => {
    const context = await setup();
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    await context.tax.set({
      taxHandling: 'provider_tax',
      priceTaxBehavior: 'exclusive',
      republish: true,
    });
    const configurationId = context.configuration().id;
    const billedWith = (externalPriceId: string) =>
      providerPlan(
        context.mappings,
        configurationId,
        {
          externalSubscriptionId: 'sub_1',
          status: 'active',
          currentPeriodStart: FIRST.start,
          currentPeriodEnd: FIRST.end,
          cancelAtPeriodEnd: false,
          externalPriceId,
          quantity: 1,
          currentPeriodPaid: true,
          latestInvoice: null,
          trialEndsAt: null,
        },
        null,
      );
    await expect(billedWith('price_pilo_1')).resolves.toEqual({
      catalogPriceId: 'prc_monthly',
      quantity: 1,
    });
    await expect(billedWith('price_pilo_2')).resolves.toEqual({
      catalogPriceId: 'prc_monthly',
      quantity: 1,
    });
  });

  it('reads again a linked price that said nothing of tax, before calling it a conflict', async () => {
    const context = await setup();
    context.world.prices.set('price_by_hand', MONTHLY);
    await context.link.execute({ catalogPriceId: 'prc_monthly', externalPriceId: 'price_by_hand' });
    // The admin then set its tax behaviour at the provider.
    context.world.prices.get('price_by_hand')!.taxBehavior = 'exclusive';
    await expect(
      context.tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' }),
    ).resolves.toMatchObject({ conflictingPriceIds: [] });
    expect(context.mappings.rows[0]).toMatchObject({
      origin: 'MANUAL',
      externalPriceId: 'price_by_hand',
      taxBehavior: 'exclusive',
    });
    expect(context.world.publications).toEqual([]);
  });

  it('leaves a price the catalog no longer offers, which then cannot be sold', async () => {
    const context = await setup();
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    context.pro.prices[0]!.active = false;
    const view = await context.tax.set({
      taxHandling: 'provider_tax',
      priceTaxBehavior: 'exclusive',
      republish: true,
    });
    expect(view.conflictingPriceIds).toEqual(['prc_monthly']);
    await expect(context.checkout.execute({ ...buy, priceId: 'prc_monthly' })).rejects.toEqual(
      new NotPayableError('PRICE_TAX_BEHAVIOR_MISMATCH'),
    );
    expect(context.world.checkoutRequests).toEqual([]);
  });

  it('moves between tax behaviours by publishing again, and back to none without', async () => {
    const context = await setup();
    await context.tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' });
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    await expect(
      context.tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'inclusive' }),
    ).rejects.toEqual(new TaxBehaviorConflictError(['prc_monthly']));
    // The product has no tax code yet: the merchant of record needs one.
    await expect(
      context.tax.set({ taxHandling: 'merchant_of_record', priceTaxBehavior: 'exclusive' }),
    ).rejects.toEqual(new ProductTaxCodeRequiredError('prd_pro', null));
    // none asks nothing of prices: whatever they say of tax, they stay sellable.
    await expect(context.tax.set({ taxHandling: 'none' })).resolves.toMatchObject({
      taxHandling: 'none',
      conflictingPriceIds: [],
    });
    expect(context.world.publications).toHaveLength(1);
  });
});

describe('product tax codes (#437)', () => {
  it('keeps a default for the application and a product’s own, and publishes with them', async () => {
    const context = await setup();
    expect(await context.codes.get()).toEqual({
      provider: 'stripe',
      defaultTaxCode: null,
      products: [],
      known: context.world.taxCodes,
    });
    await context.codes.setDefault({ taxCode: 'txcd_10000000' });
    const view = await context.codes.setForProduct({ productId: 'prd_pro', taxCode: SAAS });
    expect(view).toMatchObject({
      defaultTaxCode: 'txcd_10000000',
      products: [{ productId: 'prd_pro', taxCode: SAAS }],
    });
    await context.publish.all({});
    expect(context.world.products.get('prod_prd_pro')?.taxCode).toBe(SAAS);
    expect(context.world.products.get('prod_prd_pack')?.taxCode).toBe('txcd_10000000');
    // Removing the product's own code gives it the default again.
    await context.codes.setForProduct({ productId: 'prd_pro', taxCode: null });
    expect((await context.codes.get()).products).toEqual([]);
  });

  it('asks the published products to follow a code that changes', async () => {
    const context = await setup();
    await context.codes.setDefault({ taxCode: SAAS });
    // Nothing is published yet: nothing to follow.
    expect(context.queue.jobs).toEqual([]);
    await context.publish.all({});
    await context.codes.setForProduct({ productId: 'prd_pack', taxCode: 'txcd_10000000' });
    expect(context.queue.jobs.map((job) => job.data)).toEqual([{ catalogProductId: 'prd_pack' }]);
    await context.sync.execute({ catalogProductId: 'prd_pack' });
    expect(context.world.products.get('prod_prd_pack')?.taxCode).toBe('txcd_10000000');
    context.queue.jobs.length = 0;
    await context.codes.setDefault({ taxCode: null });
    expect(context.queue.jobs.map((job) => job.data)).toEqual([
      { catalogProductId: 'prd_pro' },
      { catalogProductId: 'prd_pack' },
    ]);
    await context.sync.execute({ catalogProductId: 'prd_pro' });
    expect(context.world.products.get('prod_prd_pro')?.taxCode).toBeNull();
  });

  it('refuses a code the provider cannot take, and a product the catalog does not have', async () => {
    const context = await setup();
    await expect(context.codes.setDefault({ taxCode: 'saas' })).rejects.toEqual(
      new ProductTaxCodeInvalidError('saas'),
    );
    await expect(context.codes.setDefault({ taxCode: '' })).rejects.toBeInstanceOf(
      BillingInvalidError,
    );
    await expect(
      context.codes.setForProduct({ productId: 'prd_unknown', taxCode: SAAS }),
    ).rejects.toBeInstanceOf(CatalogProductNotFoundError);
    expect(context.taxCodes.rows).toEqual([]);
    // A code of the right shape the provider does not know is refused when it is published.
    context.world.unknownTaxCodes.push('txcd_00000000');
    await context.codes.setDefault({ taxCode: 'txcd_00000000' });
    await expect(context.publish.price({ catalogPriceId: 'prc_monthly' })).rejects.toEqual(
      new ProductTaxCodeInvalidError('txcd_00000000'),
    );
  });
});

describe('the provider as merchant of record (#437)', () => {
  const merchant = { taxHandling: 'merchant_of_record', priceTaxBehavior: 'exclusive' } as const;

  it('publishes a product only with a tax code the provider accepts for it', async () => {
    const context = await setup();
    await context.tax.set(merchant);
    await expect(context.publish.price({ catalogPriceId: 'prc_monthly' })).rejects.toEqual(
      new ProductTaxCodeRequiredError('prd_pro', null),
    );
    // A code of the provider that is not a digital product: not eligible.
    await context.codes.setDefault({ taxCode: 'txcd_99999999' });
    await expect(context.publish.price({ catalogPriceId: 'prc_monthly' })).rejects.toEqual(
      new ProductTaxCodeRequiredError('prd_pro', 'txcd_99999999'),
    );
    expect(context.world.publications).toEqual([]);
    expect((await context.publish.all({})).items.map((item) => item.outcome)).toEqual([
      'FAILED',
      'FAILED',
      'FAILED',
    ]);
    await context.codes.setForProduct({ productId: 'prd_pro', taxCode: SAAS });
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    expect(context.world.publications[0]).toMatchObject({
      taxCode: SAAS,
      taxBehavior: 'exclusive',
    });
  });

  it('is refused while a published product has no eligible tax code', async () => {
    const context = await setup();
    await context.tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' });
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    await expect(context.tax.set(merchant)).rejects.toEqual(
      new ProductTaxCodeRequiredError('prd_pro', null),
    );
    expect(context.configuration().taxHandling).toBe('provider_tax');
    await context.codes.setDefault({ taxCode: SAAS });
    await expect(context.tax.set(merchant)).resolves.toMatchObject(merchant);
  });

  it('never lets a published product lose its eligible tax code', async () => {
    const context = await setup();
    await context.codes.setDefault({ taxCode: SAAS });
    await context.tax.set(merchant);
    await context.publish.price({ catalogPriceId: 'prc_monthly' });
    await expect(context.codes.setDefault({ taxCode: null })).rejects.toEqual(
      new ProductTaxCodeRequiredError('prd_pro', null),
    );
    await expect(
      context.codes.setForProduct({ productId: 'prd_pro', taxCode: 'txcd_99999999' }),
    ).rejects.toEqual(new ProductTaxCodeRequiredError('prd_pro', 'txcd_99999999'));
    expect(context.taxCodes.rows.map((row) => [row.catalogProductId, row.taxCode])).toEqual([
      [null, SAAS],
    ]);
    // A product not published yet may still be given any code of the provider.
    await context.codes.setForProduct({ productId: 'prd_pack', taxCode: 'txcd_99999999' });
    // Its own eligible code lets the default go.
    await context.codes.setForProduct({ productId: 'prd_pro', taxCode: 'txcd_10000000' });
    await expect(context.codes.setDefault({ taxCode: null })).resolves.toMatchObject({
      defaultTaxCode: null,
    });
  });
});

// Pro monthly and the pack, published with the handling's tax behaviour.
async function selling(
  taxHandling: TaxHandling,
  priceTaxBehavior: 'exclusive' | 'inclusive' | null = null,
) {
  const context = await setup();
  await context.codes.setDefault({ taxCode: SAAS });
  await context.tax.set({ taxHandling, priceTaxBehavior });
  await context.publish.all({});
  return context;
}

describe('invoices of one-time purchases (#509)', () => {
  const issuer = {
    legalName: 'Example SAS',
    address: '1 rue de la Paix, 75002 Paris',
    taxId: 'TVA FR12345678901',
    legalNotice: null,
  };

  it.each([
    ['none', null],
    ['provider_tax', 'exclusive'],
  ] as const)(
    'asks one with the seller for a one-time sale under %s, never for a subscription',
    async (handling, prices) => {
      const context = await selling(handling, prices);
      await context.settings.execute({ oneTimePurchaseInvoices: true, invoiceIssuer: issuer });
      await context.checkout.execute({ ...buy, priceId: 'prc_monthly' });
      await context.checkout.execute({ ...buy, priceId: 'prc_pack' });
      expect(context.world.checkoutRequests.map(({ mode, invoice }) => [mode, invoice])).toEqual([
        ['subscription', null],
        ['payment', issuer],
      ]);
    },
  );

  it('asks none while they are off, nor of a merchant of record', async () => {
    const off = await selling('none');
    await off.settings.execute({ invoiceIssuer: issuer });
    await off.checkout.execute({ ...buy, priceId: 'prc_pack' });
    const merchant = await selling('merchant_of_record', 'inclusive');
    await merchant.settings.execute({ oneTimePurchaseInvoices: true, invoiceIssuer: issuer });
    await merchant.checkout.execute({ ...buy, priceId: 'prc_pack' });
    expect([off, merchant].map((context) => context.world.checkoutRequests[0]?.invoice)).toEqual([
      null,
      null,
    ]);
  });
});

describe('checkouts under each tax handling (#437)', () => {
  it.each([
    ['none', null],
    ['provider_tax', 'exclusive'],
    ['merchant_of_record', 'inclusive'],
  ] as const)(
    'asks the provider for %s, and freezes it with the sale',
    async (handling, prices) => {
      const context = await selling(handling, prices);
      const subscription = await context.checkout.execute({ ...buy, priceId: 'prc_monthly' });
      const payment = await context.checkout.execute({ ...buy, priceId: 'prc_pack', quantity: 2 });
      expect(context.world.checkoutRequests.map((request) => [request.mode, request.tax])).toEqual([
        ['subscription', handling],
        ['payment', handling],
      ]);
      for (const checkout of [subscription, payment]) {
        expect(checkout.toState()).toMatchObject({
          taxHandling: handling,
          priceTaxBehavior: prices,
          taxAmount: 0,
        });
      }
      // The frozen amount is the catalog's, whatever the tax.
      expect(subscription.toState().amount).toBe(3900);
      expect(payment.toState().amount).toBe(4000);
    },
  );

  it('none: the provider total is the sale, and tax it reports is not looked at', async () => {
    const context = await selling('none');
    await context.checkout.execute({ ...buy, priceId: 'prc_pack' });
    context.world.pay('cs_1');
    await context.paid('cs_1');
    expect([...context.store.checkouts.values()][0]).toMatchObject({
      status: 'PAID',
      amount: 2000,
      taxAmount: 0,
    });
    expect(journal(context)).toEqual([['PURCHASE_PAID', 2000, 0, 0]]);
    // A total that is not the sale's grants nothing, as before.
    await context.checkout.execute({ ...buy, priceId: 'prc_pack' });
    Object.assign(context.world.sessions.get('cs_2')!, { amountTotal: 2400, amountTax: 400 });
    context.world.pay('cs_2');
    await expect(context.paid('cs_2')).rejects.toBeInstanceOf(CheckoutMismatchError);
  });

  it('exclusive prices: tax is charged on top, and is never revenue', async () => {
    const context = await selling('provider_tax', 'exclusive');
    await context.checkout.execute({ ...buy, priceId: 'prc_pack' });
    // 20 % on top of 20.00.
    expect(context.world.sessions.get('cs_1')).toMatchObject({ amountTotal: 2400, amountTax: 400 });
    context.world.pay('cs_1');
    await context.paid('cs_1');
    await context.paid('cs_1');
    expect([...context.store.checkouts.values()][0]).toMatchObject({
      status: 'PAID',
      amount: 2000,
      taxAmount: 400,
    });
    expect([...context.store.purchases.values()][0]).toMatchObject({ amount: 2000 });
    expect(journal(context)).toEqual([['PURCHASE_PAID', 2000, 400, 0]]);
    // The sale must still be the catalog's once tax is set apart.
    await context.checkout.execute({ ...buy, priceId: 'prc_pack' });
    Object.assign(context.world.sessions.get('cs_2')!, { amountTotal: 2500, amountTax: 400 });
    context.world.pay('cs_2');
    await expect(context.paid('cs_2')).rejects.toBeInstanceOf(CheckoutMismatchError);
  });

  it('inclusive prices: tax is inside the price, and taken out of revenue', async () => {
    const context = await selling('provider_tax', 'inclusive');
    await context.checkout.execute({ ...buy, priceId: 'prc_pack' });
    // 20 % inside 20.00: 16.67 + 3.33.
    expect(context.world.sessions.get('cs_1')).toMatchObject({ amountTotal: 2000, amountTax: 333 });
    context.world.pay('cs_1');
    await context.paid('cs_1');
    expect([...context.store.checkouts.values()][0]).toMatchObject({
      status: 'PAID',
      amount: 2000,
      taxAmount: 333,
    });
    expect(journal(context)).toEqual([['PURCHASE_PAID', 1667, 333, 0]]);
  });

  it('a buyer the provider taxes at zero pays the catalog price', async () => {
    const context = await selling('provider_tax', 'exclusive');
    // A reverse charge, or a country without registration.
    context.world.taxRate = 0;
    await context.checkout.execute({ ...buy, priceId: 'prc_pack' });
    context.world.pay('cs_1');
    await context.paid('cs_1');
    expect(journal(context)).toEqual([['PURCHASE_PAID', 2000, 0, 0]]);
  });

  it('a subscription: its first period and its renewals are recorded net of tax', async () => {
    const context = await selling('merchant_of_record', 'exclusive');
    await context.checkout.execute({ ...buy, priceId: 'prc_monthly' });
    context.world.pay('cs_1', FIRST);
    await context.paid('cs_1');
    current = SECOND.start;
    // The renewal invoice: 39.00 and 7.80 of tax.
    context.world.renew('sub_cs_1', SECOND, true, 4680, 780);
    await context.renewed('sub_cs_1');
    await context.renewed('sub_cs_1');
    expect(journal(context)).toEqual([
      // MRR is the catalog's price: tax-exclusive here, so net of tax.
      ['SUBSCRIPTION_STARTED', 3900, 780, 3900],
      ['SUBSCRIPTION_PAID', 3900, 780, 0],
    ]);
  });

  it('refuses a price whose tax behaviour is not the configuration’s, before any provider call', async () => {
    const context = await selling('none');
    context.world.prices.set('price_plain', PACK);
    // A hand-linked price that says nothing of tax, then a tax handling it does not fit.
    context.mappings.rows.length = 0;
    await context.link.execute({ catalogPriceId: 'prc_pack', externalPriceId: 'price_plain' });
    context.configuration().taxHandling = 'provider_tax';
    context.configuration().priceTaxBehavior = 'exclusive';
    await expect(context.checkout.execute({ ...buy, priceId: 'prc_pack' })).rejects.toEqual(
      new NotPayableError('PRICE_TAX_BEHAVIOR_MISMATCH'),
    );
    expect(context.world.checkoutRequests).toEqual([]);
    expect(context.store.checkouts.size).toBe(0);
  });

  it('a subscription keeps its own tax handling when the setting changes', async () => {
    const context = await selling('provider_tax', 'exclusive');
    await context.checkout.execute({ ...buy, priceId: 'prc_monthly' });
    context.world.pay('cs_1', FIRST);
    await context.paid('cs_1');
    const before = structuredClone([...context.store.subscriptions.values()]);
    const requests = context.world.checkoutRequests.length;
    await context.tax.set({ taxHandling: 'none' });
    await context.tax.set({
      taxHandling: 'provider_tax',
      priceTaxBehavior: 'inclusive',
      republish: true,
    });
    // Nothing was asked of the provider about the subscription, and billing's row is as it was.
    expect([...context.store.subscriptions.values()]).toEqual(before);
    expect(context.world.changes).toEqual([]);
    expect(context.world.cancellations).toEqual([]);
    expect(context.world.checkoutRequests).toHaveLength(requests);
    // Its renewal, billed with the replaced price, still converges on its catalog price.
    current = SECOND.start;
    context.world.renew('sub_cs_1', SECOND, true, 4680, 780);
    await context.renewed('sub_cs_1');
    expect([...context.store.subscriptions.values()][0]).toMatchObject({
      catalogPriceId: 'prc_monthly',
      currentPeriodStart: SECOND.start,
    });
    // A new checkout follows the new setting.
    await context.checkout.execute({ ...buy, priceId: 'prc_pack' });
    expect(context.world.checkoutRequests.at(-1)).toMatchObject({ tax: 'provider_tax' });
    expect(context.world.sessions.get('cs_2')).toMatchObject({ amountTotal: 2000, amountTax: 333 });
  });

  it('a plan change needs a price that fits the tax handling of its configuration', async () => {
    const context = await selling('provider_tax', 'exclusive');
    await context.checkout.execute({ ...buy, priceId: 'prc_monthly' });
    context.world.pay('cs_1', FIRST);
    await context.paid('cs_1');
    const [subscription] = [...context.store.subscriptions.values()];
    context.sales.changeAnswers.set('prc_yearly', {
      allowed: true,
      productName: 'Pro',
      revisionId: 'prv_pro_1',
      priceId: 'prc_yearly',
      quantity: 1,
      isUpgrade: true,
      timing: 'IMMEDIATE',
    });
    const change = {
      ...buy,
      subscriptionId: subscription!.id,
      priceId: 'prc_yearly',
    };
    // The yearly price is mapped, but says something else of tax.
    context.mappings.rows.find((row) => row.catalogPriceId === 'prc_yearly')!.taxBehavior =
      'inclusive';
    await expect(context.change.execute(change)).rejects.toEqual(
      new ChangeNotAllowedError('PRICE_TAX_BEHAVIOR_MISMATCH'),
    );
    expect(context.world.changes).toEqual([]);
    context.mappings.rows.find((row) => row.catalogPriceId === 'prc_yearly')!.taxBehavior =
      'exclusive';
    await context.change.execute(change);
    expect(context.world.changes).toEqual([
      {
        externalSubscriptionId: 'sub_cs_1',
        externalPriceId: 'price_pilo_2',
        quantity: 1,
        timing: 'IMMEDIATE',
      },
    ]);
  });
});
