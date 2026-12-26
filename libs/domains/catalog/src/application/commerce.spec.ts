import type { PageRequest } from '@pilo/pagination';
import { describe, expect, it } from 'vitest';
import {
  AccessPendingError,
  CatalogInvalidError,
  GroupAlreadyActiveError,
  ProductInUseError,
  ProductNotFoundError,
  PermissionDeniedError,
  PriceCadenceTakenError,
  SubscriptionBillingManagedError,
  SubscriptionEndedError,
} from '../domain/errors.js';
import { AddPrice } from './add-price.js';
import { BrowseCatalog } from './browse-catalog.js';
import { CancelSubscription, ResumeSubscription } from './cancel-subscription.js';
import { ChangeBillingSubscription } from './change-billing-subscription.js';
import { PrepareBillingChange } from './prepare-billing-change.js';
import { ChangeSubscription } from './change-subscription.js';
import { CommerceEngine } from './commerce-engine.js';
import { CreateMarket } from './create-market.js';
import { CreateProductGroup } from './create-product-group.js';
import { CreateProduct } from './create-product.js';
import { DeleteProduct } from './delete-product.js';
import { DescribeOrganizationCommerce } from './describe-organization-commerce.js';
import { GetMyOrganizationCommerce } from './get-my-organization-commerce.js';
import { GetProductCustomers } from './get-product-customers.js';
import { MigrateRevision } from './migrate-revision.js';
import { PreviewRevisionMigration } from './preview-revision-migration.js';
import { PublishRevision } from './publish-revision.js';
import { PrepareBillingSale } from './prepare-billing-sale.js';
import { PurchaseProduct } from './purchase-product.js';
import { RecordBillingPurchase } from './record-billing-purchase.js';
import { StartBillingSubscription } from './start-billing-subscription.js';
import { AdvanceBillingSubscription } from './advance-billing-subscription.js';
import { EndBillingSubscription } from './end-billing-subscription.js';
import { PutProductTranslation } from './put-product-translation.js';
import { RefundPurchase } from './refund-purchase.js';
import { RenewDueSubscriptions } from './renew-due-subscriptions.js';
import { ListSalesPurchases } from './list-sales-purchases.js';
import { ListSalesSubscriptions } from './list-sales-subscriptions.js';
import { Subscribe } from './subscribe.js';
import {
  InMemoryCustomers,
  InMemoryPaymentHealth,
  InMemoryCatalogSettings,
  InMemoryCommerce,
  InMemoryGroups,
  InMemoryMarkets,
  InMemoryProducts,
  InMemoryOrganizations,
  InMemoryPrices,
  InMemoryRevisions,
  InMemoryTranslations,
  InMemorySubscriptionDiscounts,
  InMemorySubscriptionProviders,
} from './testing.js';
import { UpdateCatalogSettings } from './update-catalog-settings.js';
import { UpdateProductGroup } from './update-product-group.js';

const DAY = 86_400_000;
const monthlyCredits = (amount: number) => ({
  unit: 'credits',
  amount,
  cadence: 'month' as const,
  expiration: 'end_of_period' as const,
  expirationDays: null,
});
const monthly = { type: 'recurring' as const, currency: 'EUR', interval: 'month' as const };

function setup() {
  let now = new Date('2026-01-12T00:00:00Z');
  const clock = () => now;
  const revisions = new InMemoryRevisions();
  const products = new InMemoryProducts(revisions);
  revisions.products = products;
  const prices = new InMemoryPrices();
  const groups = new InMemoryGroups(products);
  const markets = new InMemoryMarkets();
  const translations = new InMemoryTranslations();
  const settings = new InMemoryCatalogSettings();
  const store = new InMemoryCommerce({ products, revisions, prices, groups, markets, settings });
  const organizations = new InMemoryOrganizations();
  organizations.organizations.add('org_x').add('org_y');
  organizations.members.set('org_x:usr_ada', ['billing.manage']);
  organizations.members.set('org_x:usr_bob', ['project.view']);
  organizations.people.set('ada', {
    accountId: 'usr_ada',
    email: 'ada@example.com',
    firstName: 'Ada',
    hasAccess: true,
  });
  organizations.people.set('bob', {
    accountId: 'usr_bob',
    email: 'bob@example.com',
    firstName: 'Bob',
    hasAccess: true,
  });
  organizations.people.set('wes', {
    accountId: 'usr_wes',
    email: 'wes@example.com',
    firstName: 'Wes',
    hasAccess: false,
  });
  const engine = new CommerceEngine();
  const customers = new InMemoryCustomers();
  const payments = new InMemoryPaymentHealth();
  const deps = { products, revisions, prices, store, engine, organizations, settings, clock };
  const providers = new InMemorySubscriptionProviders();
  const subscriptionDiscounts = new InMemorySubscriptionDiscounts();
  const describeCommerce = new DescribeOrganizationCommerce(
    store,
    engine,
    organizations,
    providers,
    subscriptionDiscounts,
    clock,
  );
  return {
    products,
    prices,
    store,
    travel: (days: number) => {
      now = new Date(now.getTime() + days * DAY);
    },
    createGroup: new CreateProductGroup(groups, clock),
    updateGroup: new UpdateProductGroup(groups, products, prices, clock),
    createProduct: new CreateProduct(products, revisions, groups, clock),
    publish: new PublishRevision(products, revisions, clock),
    addPrice: new AddPrice(products, prices, markets, clock),
    createMarket: new CreateMarket(markets, clock),
    translate: new PutProductTranslation(products, revisions, translations, settings, clock),
    browse: new BrowseCatalog({
      products,
      revisions,
      prices,
      groups,
      markets,
      translations,
      settings,
    }),
    deleteProduct: new DeleteProduct(products),
    updateSettings: new UpdateCatalogSettings(settings, groups, clock),
    subscribe: new Subscribe(deps),
    change: new ChangeSubscription(deps),
    cancel: new CancelSubscription(store, engine, clock),
    resume: new ResumeSubscription(store, engine, clock),
    purchase: new PurchaseProduct(deps),
    prepareSale: new PrepareBillingSale(deps),
    recordBillingPurchase: new RecordBillingPurchase(store, engine, clock),
    startBilling: new StartBillingSubscription(store, engine, clock),
    advanceBilling: new AdvanceBillingSubscription(store, engine, clock),
    endBilling: new EndBillingSubscription(store, engine, clock),
    prepareChange: new PrepareBillingChange(store, engine, clock),
    changeBilling: new ChangeBillingSubscription(store, engine, clock),
    refund: new RefundPurchase(store, engine, clock),
    migrate: new MigrateRevision(products, revisions, store, engine, clock),
    productCustomers: new GetProductCustomers(products, revisions, prices, store, clock),
    previewMigration: new PreviewRevisionMigration(products, revisions, store, customers, clock),
    sweep: new RenewDueSubscriptions(store, engine, clock),
    clock,
    engine,
    providers,
    describe: describeCommerce,
    mine: new GetMyOrganizationCommerce(organizations, organizations, describeCommerce),
    organizations,
    customers,
    payments,
    sales: new ListSalesSubscriptions(
      store,
      { products, revisions, prices, groups, markets, settings },
      engine,
      customers,
      payments,
      subscriptionDiscounts,
      clock,
    ),
    subscriptionDiscounts,
    salesPurchases: new ListSalesPurchases(
      store,
      { products, revisions, prices, groups, markets, settings },
      engine,
      customers,
      clock,
    ),
  };
}

type Context = ReturnType<typeof setup>;

// The PRO plan of docs/CATALOG.md → Étape A, in the exclusive `main` group.
async function pro(context: Context) {
  await context.createGroup.execute({ key: 'main', name: 'Main plan', selection: 'SINGLE' });
  await context.updateSettings.execute({ primaryGroupKey: 'main' });
  await context.createProduct.execute({
    key: 'PRO',
    kind: 'plan',
    name: 'Pro',
    groupKey: 'main',
    entitlements: [
      { key: 'projects.max', type: 'limit', mode: 'SET', value: 20 },
      { key: 'members.max', type: 'limit', mode: 'SET', value: 5 },
      { key: 'custom_domain', type: 'boolean', mode: 'SET', value: true },
    ],
    allocations: [monthlyCredits(10_000)],
  });
  const monthlyPrice = await context.addPrice.execute({
    productKey: 'PRO',
    ...monthly,
    amount: 2900,
  });
  const yearlyPrice = await context.addPrice.execute({
    productKey: 'PRO',
    type: 'recurring',
    amount: 29000,
    currency: 'EUR',
    interval: 'year',
  });
  return { monthly: monthlyPrice.price, yearly: yearlyPrice.price };
}

async function productIn(
  context: Context,
  key: string,
  groupKey: string | null,
  credits = 0,
  amount = 1000,
) {
  await context.createProduct.execute({
    key,
    kind: 'plan',
    name: key,
    groupKey,
    entitlements: [],
    allocations: credits > 0 ? [monthlyCredits(credits)] : [],
  });
  return (await context.addPrice.execute({ productKey: key, ...monthly, amount })).price;
}

const credits = (view: { allocations: { unit: string; amount: number }[] }) =>
  view.allocations
    .filter((allocation) => allocation.unit === 'credits')
    .reduce((sum, allocation) => sum + allocation.amount, 0);

describe('step A scenarios', () => {
  it('1. subscribes an organization to PRO without payment', async () => {
    const context = setup();
    const prices = await pro(context);
    const subscribed = await context.subscribe.execute({
      organizationId: 'org_x',
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    expect(subscribed.subscription.toState()).toMatchObject({ status: 'active', quantity: 1 });
    const view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.entitlements).toEqual({
      'projects.max': 20,
      'members.max': 5,
      custom_domain: true,
    });
    expect(view.primaryProduct).toMatchObject({
      origin: 'subscription',
      product: expect.objectContaining({ key: 'PRO' }),
    });
    expect(view.allocations).toEqual([
      expect.objectContaining({
        unit: 'credits',
        amount: 10_000,
        reason: 'start',
        expiresAt: new Date('2026-02-12T00:00:00Z'),
      }),
    ]);
    await expect(
      context.subscribe.execute({
        organizationId: 'org_x',
        productKey: 'PRO',
        priceId: prices.monthly.id,
      }),
    ).rejects.toThrow(GroupAlreadyActiveError);
  });

  it('2. sells a lifetime product once; a SINGLE group counts purchases too', async () => {
    const context = setup();
    const prices = await pro(context);
    await context.createProduct.execute({
      key: 'LIFETIME',
      kind: 'plan',
      name: 'Lifetime',
      groupKey: 'main',
      entitlements: [{ key: 'app_access', type: 'boolean', mode: 'SET', value: true }],
      allocations: [],
    });
    const once = (
      await context.addPrice.execute({
        productKey: 'LIFETIME',
        type: 'one_time',
        amount: 19900,
        currency: 'EUR',
      })
    ).price;
    await expect(
      context.subscribe.execute({
        organizationId: 'org_y',
        productKey: 'LIFETIME',
        priceId: once.id,
      }),
    ).rejects.toThrow(CatalogInvalidError);
    const bought = await context.purchase.execute({
      organizationId: 'org_y',
      productKey: 'LIFETIME',
      priceId: once.id,
    });
    const view = await context.describe.execute({ organizationId: 'org_y' });
    expect(view).toMatchObject({
      entitlements: { app_access: true },
      subscriptions: [],
      primaryProduct: { origin: 'purchase' },
    });
    await expect(
      context.subscribe.execute({
        organizationId: 'org_y',
        productKey: 'PRO',
        priceId: prices.monthly.id,
      }),
    ).rejects.toThrow(GroupAlreadyActiveError);
    // The purchase stays in the history; once refunded, the group is free again.
    await context.refund.execute({ purchaseId: bought.purchase.id });
    await context.subscribe.execute({
      organizationId: 'org_y',
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    expect((await context.describe.execute({ organizationId: 'org_y' })).purchases).toHaveLength(1);
  });

  it('3. adds seats with an add-on, without changing plan', async () => {
    const context = setup();
    const prices = await pro(context);
    await context.subscribe.execute({
      organizationId: 'org_x',
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    await context.createProduct.execute({
      key: 'SEATS',
      kind: 'add_on',
      name: 'Extra seats',
      entitlements: [{ key: 'members.max', type: 'limit', mode: 'INCREMENT', value: 5 }],
      allocations: [],
    });
    const seats = (
      await context.addPrice.execute({ productKey: 'SEATS', ...monthly, amount: 1000 })
    ).price;
    await context.subscribe.execute({
      organizationId: 'org_x',
      productKey: 'SEATS',
      priceId: seats.id,
      quantity: 2,
    });
    const view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.entitlements['members.max']).toBe(15);
    expect(view.primaryProduct?.product.key).toBe('PRO');
  });

  it('4. keeps existing customers on their revision until an explicit migration', async () => {
    const context = setup();
    const prices = await pro(context);
    await context.subscribe.execute({
      organizationId: 'org_x',
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    await context.publish.execute({
      productKey: 'PRO',
      entitlements: [{ key: 'projects.max', type: 'limit', mode: 'SET', value: 50 }],
      allocations: [monthlyCredits(20_000)],
    });
    expect(
      (await context.describe.execute({ organizationId: 'org_x' })).primaryProduct?.revision.number,
    ).toBe(1);
    const migrated = await context.migrate.execute({
      productKey: 'PRO',
      toRevision: 2,
      fromRevisions: [1],
      effective: 'NEXT_PERIOD',
    });
    expect(migrated).toEqual({ subscriptions: 1, purchases: 0 });
    context.travel(31);
    const view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.primaryProduct?.revision.number).toBe(2);
    expect(view.entitlements['projects.max']).toBe(50);
    expect(credits(view)).toBe(20_000);
  });
});

describe('GetProductCustomers (#218)', () => {
  it('counts subscribers per price and customers per revision, ended ones aside', async () => {
    const context = setup();
    const prices = await pro(context);
    await context.subscribe.execute({
      organizationId: 'org_x',
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    await context.subscribe.execute({
      organizationId: 'org_y',
      productKey: 'PRO',
      priceId: prices.yearly.id,
      quantity: 3,
    });
    context.organizations.organizations.add('org_z');
    const gone = await context.subscribe.execute({
      organizationId: 'org_z',
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    await context.cancel.execute({ subscriptionId: gone.subscription.id, effective: 'IMMEDIATE' });
    await context.publish.execute({
      productKey: 'PRO',
      entitlements: [{ key: 'projects.max', type: 'limit', mode: 'SET', value: 50 }],
      allocations: [monthlyCredits(20_000)],
    });
    const before = await context.productCustomers.execute({ productKey: 'PRO' });
    expect(before.organizations).toBe(2);
    expect(before.revisions.map(({ revision, ...counts }) => [revision.number, counts])).toEqual([
      [1, { subscriptions: 2, purchases: 0, organizations: 2, scheduledSubscriptions: 0 }],
      [2, { subscriptions: 0, purchases: 0, organizations: 0, scheduledSubscriptions: 0 }],
    ]);
    expect(before.prices.map(({ price, ...counts }) => [price.id, counts])).toEqual([
      [prices.monthly.id, { subscriptions: 1, purchases: 0, quantity: 1 }],
      [prices.yearly.id, { subscriptions: 1, purchases: 0, quantity: 3 }],
    ]);
    // A NEXT_PERIOD migration shows as scheduled until it takes effect.
    await context.migrate.execute({
      productKey: 'PRO',
      toRevision: 2,
      fromRevisions: [1],
      effective: 'NEXT_PERIOD',
    });
    const scheduled = await context.productCustomers.execute({ productKey: 'PRO' });
    expect(scheduled.revisions.map((row) => row.scheduledSubscriptions)).toEqual([0, 2]);
    await expect(context.productCustomers.execute({ productKey: 'NOPE' })).rejects.toThrow(
      'Product not found',
    );
  });

  it('counts completed purchases, refunded ones aside', async () => {
    const context = setup();
    await threePurchases(context);
    const view = await context.productCustomers.execute({ productKey: 'PACK' });
    expect(view.organizations).toBe(2);
    expect(view.revisions.map(({ revision: _revision, ...counts }) => counts)).toEqual([
      { subscriptions: 0, purchases: 2, organizations: 2, scheduledSubscriptions: 0 },
    ]);
    expect(view.prices.map(({ price: _price, ...counts }) => counts)).toEqual([
      { subscriptions: 0, purchases: 2, quantity: 2 },
    ]);
  });
});

describe('PreviewRevisionMigration (#218)', () => {
  it('shows who would move, from which revision and what changes, writing nothing', async () => {
    const context = setup();
    const prices = await pro(context);
    context.customers.labelsById.set('org_x', {
      id: 'org_x',
      name: 'Acme',
      ownerEmail: 'ada@acme.test',
      logoUrl: 'https://cdn.example.com/acme.png',
    });
    const x = await context.subscribe.execute({
      organizationId: 'org_x',
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    await context.subscribe.execute({
      organizationId: 'org_y',
      productKey: 'PRO',
      priceId: prices.yearly.id,
      quantity: 2,
    });
    await context.publish.execute({
      productKey: 'PRO',
      entitlements: [
        { key: 'projects.max', type: 'limit', mode: 'SET', value: 50 },
        { key: 'members.max', type: 'limit', mode: 'SET', value: 5 },
        { key: 'api_access', type: 'boolean', mode: 'SET', value: true },
      ],
      allocations: [monthlyCredits(20_000)],
    });
    const input = {
      productKey: 'PRO',
      toRevision: 2,
      fromRevisions: [1],
      effective: 'NEXT_PERIOD' as const,
    };
    const preview = await context.previewMigration.execute(input);
    expect(preview).toMatchObject({
      toRevision: 2,
      effective: 'NEXT_PERIOD',
      subscriptions: 2,
      purchases: 0,
      truncated: false,
    });
    // Ids of the same millisecond: find each move by organization.
    const moveOf = (organizationId: string) =>
      preview.moves.find((move) => move.organization.id === organizationId);
    expect(moveOf('org_x')).toEqual({
      kind: 'subscription',
      id: x.subscription.id,
      organization: {
        id: 'org_x',
        name: 'Acme',
        ownerEmail: 'ada@acme.test',
        logoUrl: 'https://cdn.example.com/acme.png',
      },
      fromRevision: 1,
      priceId: prices.monthly.id,
      quantity: 1,
      effectiveAt: x.subscription.toState().currentPeriodEnd,
      replaces: null,
    });
    expect(moveOf('org_y')).toMatchObject({
      organization: { id: 'org_y', name: null },
      quantity: 2,
    });
    // members.max is the same; custom_domain goes, api_access comes, projects.max grows.
    expect(preview.differences).toEqual([
      {
        fromRevision: 1,
        entitlements: [
          {
            key: 'projects.max',
            from: { key: 'projects.max', type: 'limit', mode: 'SET', value: 20 },
            to: { key: 'projects.max', type: 'limit', mode: 'SET', value: 50 },
          },
          {
            key: 'custom_domain',
            from: { key: 'custom_domain', type: 'boolean', mode: 'SET', value: true },
            to: null,
          },
          {
            key: 'api_access',
            from: null,
            to: { key: 'api_access', type: 'boolean', mode: 'SET', value: true },
          },
        ],
        allocations: [
          {
            unit: 'credits',
            cadence: 'month',
            from: monthlyCredits(10_000),
            to: monthlyCredits(20_000),
          },
        ],
      },
    ]);
    // Nothing was written: the subscriptions keep their revision, nothing is scheduled.
    const view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.subscriptions[0]?.subscription.pendingChange).toBeNull();
    // The real migration moves exactly what the preview showed.
    await expect(context.migrate.execute(input)).resolves.toEqual({
      subscriptions: 2,
      purchases: 0,
    });
    // Previewed again, each subscription now replaces its scheduled change.
    const again = await context.previewMigration.execute(input);
    expect(again.moves.map((move) => move.replaces?.revisionId !== undefined)).toEqual([
      true,
      true,
    ]);
  });

  it('moves purchases only when immediate, never from the target revision', async () => {
    const context = setup();
    await threePurchases(context);
    await context.publish.execute({ productKey: 'PACK', entitlements: [], allocations: [] });
    const input = { productKey: 'PACK', toRevision: 2, fromRevisions: [1, 2] };
    const later = await context.previewMigration.execute({ ...input, effective: 'NEXT_PERIOD' });
    expect([later.purchases, later.moves]).toEqual([0, []]);
    const now = await context.previewMigration.execute({ ...input, effective: 'IMMEDIATE' });
    expect(now.purchases).toBe(2);
    // Ids of the same millisecond: compare by organization.
    expect(
      now.moves.map((move) => [move.kind, move.organization.id, move.fromRevision]).toSorted(),
    ).toEqual([
      ['purchase', 'org_b', 1],
      ['purchase', 'org_c', 1],
    ]);
    // Revision 2 is the target: no difference listed for it.
    expect(now.differences.map((difference) => difference.fromRevision)).toEqual([1]);
    await expect(
      context.previewMigration.execute({ ...input, toRevision: 9, effective: 'IMMEDIATE' }),
    ).rejects.toThrow('Product revision not found');
  });
});

describe('modules, bundles and services', () => {
  it('sells modules only, at different cadences, with no plan at all', async () => {
    const context = setup();
    await context.createGroup.execute({ key: 'modules', name: 'Modules', selection: 'MULTIPLE' });
    for (const key of ['invoice', 'stock']) {
      await context.createProduct.execute({
        key,
        kind: 'add_on',
        name: key,
        groupKey: 'modules',
        entitlements: [{ key: `${key}.enabled`, type: 'boolean', mode: 'SET', value: true }],
        allocations: [],
      });
    }
    const invoice = (
      await context.addPrice.execute({ productKey: 'invoice', ...monthly, amount: 1500 })
    ).price;
    const stock = (
      await context.addPrice.execute({
        productKey: 'stock',
        type: 'recurring',
        amount: 20000,
        currency: 'EUR',
        interval: 'year',
      })
    ).price;
    await context.subscribe.execute({
      organizationId: 'org_x',
      productKey: 'invoice',
      priceId: invoice.id,
    });
    await context.subscribe.execute({
      organizationId: 'org_x',
      productKey: 'stock',
      priceId: stock.id,
    });
    const view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.entitlements).toEqual({ 'invoice.enabled': true, 'stock.enabled': true });
    expect(view.subscriptions.map((item) => item.price.price.interval)).toEqual(['month', 'year']);
    expect(view.primaryProduct).toBeNull();
  });

  it('sells a human service without entitlements', async () => {
    const context = setup();
    await context.createProduct.execute({
      key: 'migration',
      kind: 'service',
      name: 'Assisted migration',
      entitlements: [],
      allocations: [],
    });
    const once = (
      await context.addPrice.execute({
        productKey: 'migration',
        type: 'one_time',
        amount: 49900,
        currency: 'EUR',
      })
    ).price;
    await context.purchase.execute({
      organizationId: 'org_x',
      productKey: 'migration',
      priceId: once.id,
    });
    const view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.entitlements).toEqual({});
    expect(view.purchases.map((item) => item.product.kind)).toEqual(['service']);
  });
});

describe('transitions within a SINGLE group', () => {
  it('upgrades now with the differential, downgrades at the end of the period', async () => {
    const context = setup();
    const prices = await pro(context);
    const team = await productIn(context, 'TEAM', 'main', 25_000, 9900);
    const subscription = (
      await context.subscribe.execute({
        organizationId: 'org_x',
        productKey: 'PRO',
        priceId: prices.monthly.id,
      })
    ).subscription;
    context.travel(5);
    expect(
      (
        await context.change.execute({
          subscriptionId: subscription.id,
          productKey: 'TEAM',
          priceId: team.id,
        })
      ).product.key,
    ).toBe('TEAM');
    expect(credits(await context.describe.execute({ organizationId: 'org_x' }))).toBe(25_000);
    const downgraded = await context.change.execute({
      subscriptionId: subscription.id,
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    expect(downgraded.pendingChange?.product.key).toBe('PRO');
    await context.change.execute({
      subscriptionId: subscription.id,
      productKey: 'PRO',
      priceId: prices.monthly.id,
      effective: 'IMMEDIATE',
    });
    await context.change.execute({
      subscriptionId: subscription.id,
      productKey: 'TEAM',
      priceId: team.id,
    });
    expect(credits(await context.describe.execute({ organizationId: 'org_x' }))).toBe(25_000);
  });

  it('refuses to change for a product outside the group', async () => {
    const context = setup();
    const prices = await pro(context);
    const loose = await productIn(context, 'LOOSE', null);
    const subscription = (
      await context.subscribe.execute({
        organizationId: 'org_x',
        productKey: 'PRO',
        priceId: prices.monthly.id,
      })
    ).subscription;
    await expect(
      context.change.execute({
        subscriptionId: subscription.id,
        productKey: 'LOOSE',
        priceId: loose.id,
      }),
    ).rejects.toThrow(CatalogInvalidError);
  });

  it('switches to the yearly price, keeping monthly credits', async () => {
    const context = setup();
    const prices = await pro(context);
    const subscription = (
      await context.subscribe.execute({
        organizationId: 'org_x',
        productKey: 'PRO',
        priceId: prices.monthly.id,
      })
    ).subscription;
    const changed = await context.change.execute({
      subscriptionId: subscription.id,
      priceId: prices.yearly.id,
      effective: 'IMMEDIATE',
    });
    expect(changed.subscription.currentPeriodEnd).toEqual(new Date('2027-01-12T00:00:00Z'));
    context.travel(31);
    const view = await context.describe.execute({ organizationId: 'org_x' });
    expect(credits(view)).toBe(10_000);
    expect(view.allocations[0]?.periodStart).toEqual(new Date('2026-02-12T00:00:00Z'));
  });

  it('gives the group default product and falls back to it when a product ends', async () => {
    const context = setup();
    const prices = await pro(context);
    const free = await productIn(context, 'FREE', 'main', 500, 0);
    await context.updateGroup.execute({
      groupKey: 'main',
      defaultProduct: { productKey: 'FREE', priceId: free.id },
    });
    expect(
      (await context.describe.execute({ organizationId: 'org_y' })).primaryProduct?.product.key,
    ).toBe('FREE');
    const free2 = await context.describe.execute({ organizationId: 'org_x' });
    const subscription = free2.subscriptions[0]!.subscription;
    await context.change.execute({
      subscriptionId: subscription.id,
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    await context.cancel.execute({ subscriptionId: subscription.id, effective: 'END_OF_PERIOD' });
    // Resumed, then set to end again (#520): resuming twice is refused.
    await context.resume.execute({ subscriptionId: subscription.id });
    await expect(context.resume.execute({ subscriptionId: subscription.id })).rejects.toThrow(
      CatalogInvalidError,
    );
    await context.cancel.execute({ subscriptionId: subscription.id, effective: 'END_OF_PERIOD' });
    expect(
      (await context.describe.execute({ organizationId: 'org_x' })).primaryProduct?.product.key,
    ).toBe('PRO');
    context.travel(31);
    await expect(context.resume.execute({ subscriptionId: subscription.id })).rejects.toThrow(
      SubscriptionEndedError,
    );
    expect(
      (await context.describe.execute({ organizationId: 'org_x' })).primaryProduct?.product.key,
    ).toBe('FREE');
  });
});

describe('catalog for a pricing page', () => {
  it('describes products in a locale and resolves prices per market and cadence', async () => {
    const context = setup();
    const prices = await pro(context);
    await context.createMarket.execute({
      key: 'FR',
      name: 'France',
      countries: ['FR'],
      currency: 'EUR',
    });
    await context.createMarket.execute({
      key: 'US',
      name: 'USA',
      countries: ['US'],
      currency: 'USD',
    });
    await context.addPrice.execute({
      productKey: 'PRO',
      marketKey: 'US',
      type: 'recurring',
      amount: 3500,
      currency: 'USD',
      interval: 'month',
    });
    await expect(
      context.addPrice.execute({
        productKey: 'PRO',
        marketKey: 'US',
        type: 'recurring',
        amount: 3900,
        currency: 'USD',
        interval: 'month',
      }),
    ).rejects.toThrow(PriceCadenceTakenError);
    await context.updateSettings.execute({
      defaultLocale: 'en-US',
      supportedLocales: ['en-US', 'fr-FR'],
    });
    await context.translate.execute({
      productKey: 'PRO',
      revision: 1,
      locale: 'fr-FR',
      content: {
        name: 'Pro',
        shortDescription: 'Pour les équipes',
        description: null,
        highlights: ['20 projets'],
      },
    });
    await expect(
      context.translate.execute({
        productKey: 'PRO',
        revision: 1,
        locale: 'de-DE',
        content: { name: 'Pro', shortDescription: null, description: null, highlights: [] },
      }),
    ).rejects.toThrow(CatalogInvalidError);

    const [fr] = await context.browse.list({ locale: 'fr-FR', marketKey: 'FR' });
    expect(fr?.translation?.toState()).toMatchObject({
      locale: 'fr-FR',
      shortDescription: 'Pour les équipes',
    });
    expect(fr?.prices.map((item) => item.price.id)).toEqual([prices.monthly.id, prices.yearly.id]);
    const [us] = await context.browse.list({ locale: 'en-US', marketKey: 'US' });
    // The locale never picks the price; the EUR yearly default is not shown on the USD market.
    expect(us?.prices.map((item) => [item.price.currency, item.market?.key ?? null])).toEqual([
      ['USD', 'US'],
    ]);
    expect(us?.translation).toBeNull();
    await productIn(context, 'EU_ONLY', null);
    expect(
      (await context.browse.list({ marketKey: 'US' })).map((entry) => entry.product.key),
    ).toEqual(['PRO']);
    await expect(context.browse.get({ productKey: 'EU_ONLY', marketKey: 'US' })).rejects.toThrow(
      ProductNotFoundError,
    );
  });
});

describe('sales confirmed by billing', () => {
  it('prepares a sale from the catalog declaration only', async () => {
    const context = setup();
    const prices = await pro(context);
    await context.createProduct.execute({
      key: 'credits-5000',
      kind: 'add_on',
      name: '5000 credits',
      entitlements: [],
      allocations: [],
    });
    const pack = (
      await context.addPrice.execute({
        productKey: 'credits-5000',
        type: 'one_time',
        amount: 2000,
        currency: 'EUR',
      })
    ).price;
    await expect(
      context.prepareSale.execute({ organizationId: 'org_x', priceId: pack.id }),
    ).resolves.toMatchObject({ sellable: true, type: 'one_time', amount: 2000, currency: 'EUR' });
    await expect(
      context.prepareSale.execute({ organizationId: 'org_x', priceId: 'prc_none' }),
    ).resolves.toEqual({ sellable: false, reason: 'PRICE_NOT_FOUND' });
    await context.subscribe.execute({
      organizationId: 'org_x',
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    const team = await productIn(context, 'TEAM', 'main');
    await expect(
      context.prepareSale.execute({ organizationId: 'org_x', priceId: team.id }),
    ).resolves.toEqual({ sellable: false, reason: 'GROUP_ALREADY_ACTIVE' });
  });

  it('sells a private product through a checkout link only, and leaves it out of the list (#239)', async () => {
    const context = setup();
    await context.createProduct.execute({
      key: 'VIP',
      kind: 'add_on',
      name: 'VIP',
      visibility: 'PRIVATE',
      entitlements: [],
      allocations: [],
    });
    const vip = (
      await context.addPrice.execute({
        productKey: 'VIP',
        type: 'one_time',
        amount: 50_000,
        currency: 'EUR',
      })
    ).price;
    await expect(
      context.prepareSale.execute({ organizationId: 'org_x', priceId: vip.id }),
    ).resolves.toEqual({ sellable: false, reason: 'PRIVATE' });
    await expect(
      context.prepareSale.execute({ organizationId: 'org_x', priceId: vip.id, viaLink: true }),
    ).resolves.toMatchObject({ sellable: true, amount: 50_000 });
    expect((await context.browse.list({})).map((entry) => entry.product.key)).not.toContain('VIP');
    expect((await context.browse.get({ productKey: 'VIP' })).product.key).toBe('VIP');

    const product = (await context.products.findByKey('VIP'))!;
    product.change({ visibility: 'PUBLIC' }, new Date());
    await context.products.save(product);
    expect((await context.browse.list({})).map((entry) => entry.product.key)).toContain('VIP');
  });

  it('offers the trial of the price once per organization and product (#240)', async () => {
    const context = setup();
    const trial = await productIn(context, 'TRIAL', null);
    const plan = (await context.prices.findById(trial.id))!;
    plan.setTrialDays(14, new Date());
    await context.prices.save(plan);
    const sale = () => context.prepareSale.execute({ organizationId: 'org_x', priceId: trial.id });
    await expect(sale()).resolves.toMatchObject({ sellable: true, trialDays: 14 });

    const taken = await context.subscribe.execute({
      organizationId: 'org_x',
      productKey: 'TRIAL',
      priceId: trial.id,
    });
    await context.cancel.execute({
      subscriptionId: taken.subscription.id,
      effective: 'IMMEDIATE',
    });
    // A former subscriber starts paid; another organization still gets the trial.
    await expect(sale()).resolves.toMatchObject({ sellable: true, trialDays: null });
    await expect(
      context.prepareSale.execute({ organizationId: 'org_y', priceId: trial.id }),
    ).resolves.toMatchObject({ sellable: true, trialDays: 14 });
  });

  it('records a paid sale once per reference, at the revision that was sold', async () => {
    const context = setup();
    await context.createProduct.execute({
      key: 'credits-5000',
      kind: 'add_on',
      name: '5000 credits',
      entitlements: [],
      allocations: [
        {
          unit: 'credits',
          amount: 5000,
          cadence: 'once',
          expiration: 'never',
          expirationDays: null,
        },
      ],
    });
    const pack = (
      await context.addPrice.execute({
        productKey: 'credits-5000',
        type: 'one_time',
        amount: 2000,
        currency: 'EUR',
      })
    ).price;
    const sale = await context.prepareSale.execute({ organizationId: 'org_x', priceId: pack.id });
    if (!sale.sellable) {
      throw new Error('expected a sellable price');
    }
    // A new revision published after the checkout does not change what was sold.
    await context.publish.execute({
      productKey: 'credits-5000',
      entitlements: [],
      allocations: [
        {
          unit: 'credits',
          amount: 6000,
          cadence: 'once',
          expiration: 'never',
          expirationDays: null,
        },
      ],
    });
    const record = () =>
      context.recordBillingPurchase.execute({
        organizationId: 'org_x',
        revisionId: sale.revisionId,
        priceId: sale.priceId,
        quantity: 1,
        reference: 'bpu_1',
      });
    const first = await record();
    const again = await record();
    expect(again.purchaseId).toBe(first.purchaseId);
    const view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.purchases.map((item) => item.revision.number)).toEqual([1]);
    expect(credits(view)).toBe(5000);
  });
});

describe('subscriptions managed by billing', () => {
  it('replaces the free default, never renews by itself, advances once per paid period', async () => {
    const context = setup();
    const prices = await pro(context);
    const free = await productIn(context, 'FREE', 'main', 0, 0);
    await context.updateGroup.execute({
      groupKey: 'main',
      defaultProduct: { productKey: 'FREE', priceId: free.id },
    });
    expect(
      (await context.describe.execute({ organizationId: 'org_x' })).primaryProduct?.product.key,
    ).toBe('FREE');
    // A paid PRO can be sold although FREE is active: it replaces it.
    await expect(
      context.prepareSale.execute({ organizationId: 'org_x', priceId: prices.monthly.id }),
    ).resolves.toMatchObject({ sellable: true });
    const sale = await context.prepareSale.execute({
      organizationId: 'org_x',
      priceId: prices.monthly.id,
    });
    if (!sale.sellable) {
      throw new Error('expected a sellable price');
    }
    // The provider's period, on the spec's clock (January 12th).
    const periodStart = new Date('2026-01-12T00:00:00Z');
    const periodEnd = new Date('2026-02-12T00:00:00Z');
    const start = () =>
      context.startBilling.execute({
        organizationId: 'org_x',
        revisionId: sale.revisionId,
        priceId: sale.priceId,
        quantity: 1,
        reference: 'bsb_1',
        periodStart,
        periodEnd,
      });
    const first = await start();
    expect((await start()).subscriptionId).toBe(first.subscriptionId);
    context.providers.providers.set(first.subscriptionId, 'stripe');
    let view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.primaryProduct?.product.key).toBe('PRO');
    expect(view.subscriptions).toHaveLength(1);
    // The admin sees its MRR and payment provider (#215).
    expect(view.subscriptions[0]).toMatchObject({
      mrr: { currency: 'EUR', amount: 2900 },
      provider: 'stripe',
      discount: null,
    });
    expect(credits(view)).toBe(10_000);
    // With a discount, billing's MRR after it, and the discount, reach the admin (ADR-017).
    const discount = {
      discountId: 'dsc_1',
      promotionCode: 'LAUNCH',
      percentOff: 50,
      amountOff: null,
      currency: null,
      endsAt: null,
      active: true,
    };
    context.subscriptionDiscounts.lines.push({
      subscriptionId: first.subscriptionId,
      ...discount,
      mrr: { currency: 'EUR', amount: 1450 },
    });
    expect(
      (await context.describe.execute({ organizationId: 'org_x' })).subscriptions[0],
    ).toMatchObject({ mrr: { currency: 'EUR', amount: 1450 }, discount });
    expect(
      (await context.sales.execute({})).items.find(
        (item) => item.subscription.id === first.subscriptionId,
      )?.discount,
    ).toEqual(discount);
    context.subscriptionDiscounts.lines.length = 0;

    // Months pass without payment: no new period, no new allocation, PRO stays (grace).
    context.travel(40);
    view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.primaryProduct?.product.key).toBe('PRO');
    expect(credits(view)).toBe(0);

    // Billing confirms the next period, twice: one advance, one allocation.
    const next = { start: periodEnd, end: new Date('2026-03-12T00:00:00Z') };
    const advance = () =>
      context.advanceBilling.execute({
        organizationId: 'org_x',
        reference: 'bsb_1',
        periodStart: next.start,
        periodEnd: next.end,
      });
    await expect(advance()).resolves.toEqual({ advanced: true });
    await expect(advance()).resolves.toEqual({ advanced: false });
    view = await context.describe.execute({ organizationId: 'org_x' });
    expect(credits(view)).toBe(10_000);

    // An admin never changes or cancels a paid subscription behind the provider's back.
    await expect(
      context.cancel.execute({ subscriptionId: first.subscriptionId, effective: 'IMMEDIATE' }),
    ).rejects.toThrow(SubscriptionBillingManagedError);
    await expect(
      context.change.execute({ subscriptionId: first.subscriptionId, quantity: 2 }),
    ).rejects.toThrow(SubscriptionBillingManagedError);

    // The paid subscription ends: the catalog's group gives FREE back.
    await expect(
      context.endBilling.execute({ organizationId: 'org_x', reference: 'bsb_1' }),
    ).resolves.toEqual({ ended: true });
    await expect(
      context.endBilling.execute({ organizationId: 'org_x', reference: 'bsb_1' }),
    ).resolves.toEqual({ ended: false });
    view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.primaryProduct?.product.key).toBe('FREE');
  });
});

describe('billing plan changes (D4)', () => {
  it('checks a change, applies it now with a differential, or at the renewal', async () => {
    const context = setup();
    const prices = await pro(context);
    const team = await productIn(context, 'TEAM', 'main', 25_000, 9900);
    const elsewhere = await productIn(context, 'SOLO', null, 0, 500);
    const sale = await context.prepareSale.execute({
      organizationId: 'org_x',
      priceId: prices.monthly.id,
    });
    if (!sale.sellable) {
      throw new Error('expected a sellable price');
    }
    const periodEnd = new Date('2026-02-12T00:00:00Z');
    await context.startBilling.execute({
      organizationId: 'org_x',
      revisionId: sale.revisionId,
      priceId: sale.priceId,
      quantity: 1,
      reference: 'bsb_1',
      periodStart: new Date('2026-01-12T00:00:00Z'),
      periodEnd,
    });
    const prepare = (priceId: string, reference = 'bsb_1') =>
      context.prepareChange.execute({ organizationId: 'org_x', reference, priceId });
    await expect(prepare(prices.monthly.id)).resolves.toEqual({
      allowed: false,
      reason: 'NO_CHANGE',
    });
    await expect(prepare(elsewhere.id)).resolves.toEqual({
      allowed: false,
      reason: 'NOT_SAME_GROUP',
    });
    // A private product of the group is reached through a link or the admin, never a change.
    const hidden = await productIn(context, 'HIDDEN', 'main', 0, 4900);
    const hiddenProduct = (await context.products.findByKey('HIDDEN'))!;
    hiddenProduct.change({ visibility: 'PRIVATE' }, new Date());
    await context.products.save(hiddenProduct);
    await expect(prepare(hidden.id)).resolves.toEqual({ allowed: false, reason: 'PRIVATE' });
    await expect(prepare('prc_none')).resolves.toEqual({
      allowed: false,
      reason: 'PRICE_NOT_FOUND',
    });
    await expect(prepare(team.id, 'bsb_other')).resolves.toEqual({
      allowed: false,
      reason: 'SUBSCRIPTION_NOT_FOUND',
    });
    const upgrade = await prepare(team.id);
    expect(upgrade).toMatchObject({
      allowed: true,
      productName: 'TEAM',
      quantity: 1,
      isUpgrade: true,
      timing: 'IMMEDIATE',
    });
    if (!upgrade.allowed) {
      throw new Error('expected an allowed change');
    }

    // The provider confirmed the upgrade: TEAM now, the differential once.
    const change = () =>
      context.changeBilling.execute({
        organizationId: 'org_x',
        reference: 'bsb_1',
        plan: { revisionId: upgrade.revisionId, priceId: team.id, quantity: 1 },
      });
    await expect(change()).resolves.toEqual({ changed: true });
    await expect(change()).resolves.toEqual({ changed: false });
    let view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.primaryProduct?.product.key).toBe('TEAM');
    expect(credits(view)).toBe(25_000);

    // A downgrade waits for the renewal: TEAM until then, PRO allocations after.
    await expect(prepare(prices.monthly.id)).resolves.toMatchObject({
      allowed: true,
      isUpgrade: false,
      timing: 'NEXT_PERIOD',
    });
    context.travel(31);
    const renew = () =>
      context.advanceBilling.execute({
        organizationId: 'org_x',
        reference: 'bsb_1',
        periodStart: periodEnd,
        periodEnd: new Date('2026-03-12T00:00:00Z'),
        plan: { priceId: prices.monthly.id, quantity: 1 },
      });
    await expect(renew()).resolves.toEqual({ advanced: true });
    await expect(renew()).resolves.toEqual({ advanced: false });
    view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.primaryProduct?.product.key).toBe('PRO');
    expect(credits(view)).toBe(10_000);
  });
});

// A page as a caller holds it: its items, and the place to ask the next one after.
function keyed<T>(slice: { items: T[]; next: readonly string[] | null }) {
  return { items: slice.items, next: slice.next && { key: slice.next } };
}

describe('access for the signed-in person', () => {
  it('shows entitlements to members and billing to billing.manage', async () => {
    const context = setup();
    await pro(context);
    expect(
      (await context.mine.execute({ sessionToken: 'bob', organizationId: 'org_x', billing: false }))
        .entitlements,
    ).toEqual({});
    await expect(
      context.mine.execute({ sessionToken: 'bob', organizationId: 'org_x', billing: true }),
    ).rejects.toThrow(PermissionDeniedError);
    await context.mine.execute({ sessionToken: 'ada', organizationId: 'org_x', billing: true });
    await expect(
      context.mine.execute({ sessionToken: 'wes', organizationId: 'org_x', billing: false }),
    ).rejects.toThrow(AccessPendingError);
  });

  it('reads subscriptions, purchases and allocations one page at a time', async () => {
    const context = setup();
    await context.createGroup.execute({ key: 'modules', name: 'Modules', selection: 'MULTIPLE' });
    // Five modules the organization subscribes to, each granting credits, and a pack bought five
    // times.
    for (const key of ['m1', 'm2', 'm3', 'm4', 'm5']) {
      await context.createProduct.execute({
        key,
        kind: 'add_on',
        name: key,
        groupKey: 'modules',
        entitlements: [],
        allocations: [monthlyCredits(100)],
      });
      const { price } = await context.addPrice.execute({
        productKey: key,
        ...monthly,
        amount: 500,
      });
      await context.subscribe.execute({
        organizationId: 'org_x',
        productKey: key,
        priceId: price.id,
      });
    }
    await context.createProduct.execute({
      key: 'pack',
      kind: 'add_on',
      name: 'Pack',
      groupKey: 'modules',
      entitlements: [],
      allocations: [],
    });
    const once = (
      await context.addPrice.execute({
        productKey: 'pack',
        type: 'one_time',
        amount: 900,
        currency: 'EUR',
      })
    ).price;
    for (let count = 0; count < 5; count += 1) {
      await context.purchase.execute({
        organizationId: 'org_x',
        productKey: 'pack',
        priceId: once.id,
      });
    }
    const whole = await context.mine.execute({
      sessionToken: 'ada',
      organizationId: 'org_x',
      billing: true,
    });
    const input = { sessionToken: 'ada', organizationId: 'org_x' };
    // Every page of a list, following its cursors.
    const walk = async <T>(
      read: (page: PageRequest) => Promise<{ items: T[]; next: PageRequest['after'] | null }>,
    ) => {
      const pages: T[][] = [];
      let page: PageRequest = { limit: 2 };
      for (;;) {
        const { items, next } = await read(page);
        pages.push(items);
        expect(context.store.lastPageRequest).toEqual(page);
        if (!next) {
          return pages;
        }
        page = { limit: 2, after: next };
      }
    };
    const subscriptions = await walk(async (page) =>
      keyed(await context.mine.subscriptions({ ...input, page })),
    );
    expect(subscriptions.map((items) => items.length)).toEqual([2, 2, 1]);
    expect(
      subscriptions
        .flat()
        .map((view) => view.subscription.id)
        .toSorted(),
    ).toEqual(whole.subscriptions.map((view) => view.subscription.id).toSorted());
    expect(subscriptions.flat()[0]).toMatchObject({ product: expect.anything() });

    const purchases = await walk(async (page) =>
      keyed(await context.mine.purchases({ ...input, page })),
    );
    expect(purchases.map((items) => items.length)).toEqual([2, 2, 1]);
    expect(
      purchases
        .flat()
        .map((view) => view.purchase.id)
        .toSorted(),
    ).toEqual(whole.purchases.map((view) => view.purchase.id).toSorted());

    const allocations = await walk(async (page) =>
      keyed(await context.mine.allocations({ ...input, page })),
    );
    expect(
      allocations
        .flat()
        .map((allocation) => allocation.id)
        .toSorted(),
    ).toEqual(whole.allocations.map((allocation) => allocation.id).toSorted());
    expect(allocations.flat().length).toBeGreaterThanOrEqual(5);

    // The same rights as before: billing.manage, access, a known session.
    await expect(
      context.mine.purchases({ ...input, sessionToken: 'bob', page: { limit: 2 } }),
    ).rejects.toThrow(PermissionDeniedError);
    await expect(
      context.mine.subscriptions({ ...input, sessionToken: 'wes', page: { limit: 2 } }),
    ).rejects.toThrow(AccessPendingError);
  });

  it('refuses to delete a sold product', async () => {
    const context = setup();
    await pro(context);
    context.products.sold.add([...context.products.rows.values()][0]!.id);
    await expect(context.deleteProduct.execute({ productKey: 'PRO' })).rejects.toThrow(
      ProductInUseError,
    );
  });
});

// org_x active, org_y ending at its period end, org_z past due, org_w cancelled now.
async function fourSubscriptions(context: Context) {
  const prices = await pro(context);
  const ids: Record<string, string> = {};
  for (const organizationId of ['org_x', 'org_y', 'org_z', 'org_w']) {
    context.organizations.organizations.add(organizationId);
    context.customers.labelsById.set(organizationId, {
      id: organizationId,
      name: organizationId === 'org_x' ? 'Acme Studio' : organizationId,
      ownerEmail: `${organizationId}@example.com`,
      logoUrl: null,
    });
    const { subscription } = await context.subscribe.execute({
      organizationId,
      productKey: 'PRO',
      priceId: prices.monthly.id,
    });
    ids[organizationId] = subscription.id;
  }
  await context.cancel.execute({ subscriptionId: ids.org_y ?? '', effective: 'END_OF_PERIOD' });
  await context.cancel.execute({ subscriptionId: ids.org_w ?? '', effective: 'IMMEDIATE' });
  context.payments.entries.push({
    subscriptionId: ids.org_z ?? '',
    graceEndsAt: new Date('2026-02-15T00:00:00Z'),
  });
  return ids;
}

const statuses = (page: Awaited<ReturnType<ListSalesSubscriptions['execute']>>) =>
  Object.fromEntries(page.items.map((item) => [item.organization.id, item.status]));

describe('ListSalesSubscriptions', () => {
  it('gives each subscription its Sales status, with counts per status', async () => {
    const context = setup();
    await fourSubscriptions(context);
    const page = await context.sales.execute({});
    expect(statuses(page)).toEqual({
      org_x: 'active',
      org_y: 'ending',
      org_z: 'past_due',
      org_w: 'ended',
    });
    expect(page.counts).toEqual({
      trialing: 0,
      active: 1,
      past_due: 1,
      ending: 1,
      ended: 1,
      endedRecently: 1,
    });
    const pastDue = await context.sales.execute({ status: 'past_due' });
    expect(pastDue.items).toHaveLength(1);
    expect(pastDue.items[0]).toMatchObject({
      organization: { id: 'org_z', ownerEmail: 'org_z@example.com' },
      graceEndsAt: new Date('2026-02-15T00:00:00Z'),
      renewsAt: new Date('2026-02-12T00:00:00Z'),
    });
    // The counts ignore the status filter.
    expect(pastDue.counts).toEqual(page.counts);
  });

  it('shows a subscription in its free trial as trialing, until the trial ends (#240)', async () => {
    const context = setup();
    const prices = await pro(context);
    context.organizations.organizations.add('org_t');
    const sale = await context.prepareSale.execute({
      organizationId: 'org_t',
      priceId: prices.monthly.id,
    });
    if (!sale.sellable) {
      throw new Error('expected a sellable price');
    }
    const trialEndsAt = new Date('2026-01-26T00:00:00Z');
    await context.startBilling.execute({
      organizationId: 'org_t',
      revisionId: sale.revisionId,
      priceId: sale.priceId,
      quantity: 1,
      reference: 'bsu_t',
      periodStart: new Date('2026-01-12T00:00:00Z'),
      periodEnd: trialEndsAt,
      trialEndsAt,
    });
    const page = await context.sales.execute({ status: 'trialing' });
    expect(statuses(page)).toEqual({ org_t: 'trialing' });
    expect(page.counts).toMatchObject({ trialing: 1, active: 0 });
    expect(page.items[0]?.subscription.toState().trialEndsAt).toEqual(trialEndsAt);
    // Rights and credits from the start of the trial.
    const view = await context.describe.execute({ organizationId: 'org_t' });
    expect(view.primaryProduct?.product.key).toBe('PRO');
    expect(credits(view)).toBe(10_000);
    // Once its first period is paid (billing advances it), it is active.
    await context.advanceBilling.execute({
      organizationId: 'org_t',
      reference: 'bsu_t',
      periodStart: trialEndsAt,
      periodEnd: new Date('2026-02-26T00:00:00Z'),
    });
    context.travel(15);
    expect(statuses(await context.sales.execute({}))).toEqual({ org_t: 'active' });
  });

  it('projects lazy renewals and ends', async () => {
    const context = setup();
    await fourSubscriptions(context);
    context.travel(45);
    const page = await context.sales.execute({});
    expect(statuses(page)).toMatchObject({ org_x: 'active', org_y: 'ended' });
    const active = page.items.find((item) => item.organization.id === 'org_x');
    expect(active?.renewsAt).toEqual(new Date('2026-03-12T00:00:00Z'));
    expect(page.counts).toMatchObject({ ended: 2, endedRecently: 1 });
  });

  it('filters by organization search and product, and pages', async () => {
    const context = setup();
    await fourSubscriptions(context);
    expect(statuses(await context.sales.execute({ query: 'acme' }))).toEqual({ org_x: 'active' });
    expect((await context.sales.execute({ query: 'nobody' })).items).toEqual([]);
    expect((await context.sales.execute({ productKey: 'UNKNOWN' })).counts.active).toBe(0);
    const first = await context.sales.execute({ limit: 3 });
    expect(first.items).toHaveLength(3);
    const second = await context.sales.execute({ limit: 3, before: first.next ?? undefined });
    expect(second.items).toHaveLength(1);
    expect(second.next).toBeNull();
  });

  it('keeps the subscriptions created in [from, to), counts included (#217)', async () => {
    const context = setup();
    await fourSubscriptions(context);
    const created = {
      from: new Date('2026-01-12T00:00:00Z'),
      to: new Date('2026-01-13T00:00:00Z'),
    };
    expect((await context.sales.execute(created)).items).toHaveLength(4);
    const later = await context.sales.execute({ from: created.to });
    expect(later.items).toEqual([]);
    expect(later.counts).toMatchObject({ active: 0, ending: 0, past_due: 0, ended: 0 });
  });

  it('exports every subscription the filters keep, without paging (#217)', async () => {
    const context = setup();
    await fourSubscriptions(context);
    const page = await context.sales.execute({});
    const all = await context.sales.export({});
    expect(all.map((item) => [item.subscription.id, item.status])).toEqual(
      page.items.map((item) => [item.subscription.id, item.status]),
    );
    expect(await context.sales.export({ productKey: 'UNKNOWN' })).toEqual([]);
    expect(await context.sales.export({ from: new Date('2026-01-13T00:00:00Z') })).toEqual([]);
  });
});

// org_a bought in the console then was refunded, org_b paid through billing, and org_c bought
// 45 days later.
async function threePurchases(context: Context) {
  await context.createProduct.execute({
    key: 'PACK',
    kind: 'add_on',
    name: 'Credit pack',
    entitlements: [],
    allocations: [],
  });
  const price = (
    await context.addPrice.execute({
      productKey: 'PACK',
      type: 'one_time',
      amount: 2000,
      currency: 'EUR',
    })
  ).price;
  for (const organizationId of ['org_a', 'org_b', 'org_c']) {
    context.organizations.organizations.add(organizationId);
    context.customers.labelsById.set(organizationId, {
      id: organizationId,
      name: organizationId === 'org_a' ? 'Acme Studio' : organizationId,
      ownerEmail: `${organizationId}@example.com`,
      logoUrl: null,
    });
  }
  const bought = await context.purchase.execute({
    organizationId: 'org_a',
    productKey: 'PACK',
    priceId: price.id,
  });
  await context.refund.execute({ purchaseId: bought.purchase.id });
  await context.recordBillingPurchase.execute({
    organizationId: 'org_b',
    revisionId: bought.purchase.revisionId,
    priceId: price.id,
    quantity: 1,
    reference: 'bpu_1',
  });
  context.travel(45);
  await context.purchase.execute({
    organizationId: 'org_c',
    productKey: 'PACK',
    priceId: price.id,
  });
}

describe('ListSalesPurchases', () => {
  it('lists every purchase with its organization, management and counts', async () => {
    const context = setup();
    await threePurchases(context);
    const page = await context.salesPurchases.execute({});
    // Same-millisecond ids: compare by organization.
    expect(
      Object.fromEntries(
        page.items.map((item) => [
          item.organization.id,
          [item.purchase.toState().status, item.management],
        ]),
      ),
    ).toEqual({
      org_a: ['refunded', 'AUTONOMOUS'],
      org_b: ['completed', 'BILLING'],
      org_c: ['completed', 'AUTONOMOUS'],
    });
    expect(page.counts).toEqual({ completed: 2, refunded: 1, purchasedRecently: 1 });
    const refunded = await context.salesPurchases.execute({ status: 'refunded' });
    expect(refunded.items.map((item) => item.organization.name)).toEqual(['Acme Studio']);
    // The counts ignore the status filter.
    expect(refunded.counts).toEqual(page.counts);
  });

  it('filters by organization search and product, and pages', async () => {
    const context = setup();
    await threePurchases(context);
    const found = await context.salesPurchases.execute({ query: 'acme' });
    expect(found.items.map((item) => item.organization.id)).toEqual(['org_a']);
    expect(found.counts).toEqual({ completed: 0, refunded: 1, purchasedRecently: 0 });
    expect((await context.salesPurchases.execute({ productKey: 'UNKNOWN' })).items).toEqual([]);
    const first = await context.salesPurchases.execute({ limit: 2 });
    expect(first.items).toHaveLength(2);
    const second = await context.salesPurchases.execute({
      limit: 2,
      before: first.next ?? undefined,
    });
    expect(second.items).toHaveLength(1);
    expect(
      [...first.items, ...second.items].map((item) => item.organization.id).toSorted(),
    ).toEqual(['org_a', 'org_b', 'org_c']);
    expect(second.next).toBeNull();
  });

  it('keeps the purchases created in [from, to), counts included (#217)', async () => {
    const context = setup();
    await threePurchases(context);
    const february = new Date('2026-02-01T00:00:00Z');
    const late = await context.salesPurchases.execute({ from: february });
    expect(late.items.map((item) => item.organization.id)).toEqual(['org_c']);
    expect(late.counts).toMatchObject({ completed: 1, refunded: 0 });
    const early = await context.salesPurchases.execute({ to: february });
    expect(early.items.map((item) => item.organization.id).toSorted()).toEqual(['org_a', 'org_b']);
  });

  it('exports every purchase the filters keep, without paging (#217)', async () => {
    const context = setup();
    await threePurchases(context);
    const all = await context.salesPurchases.export({});
    expect(all.map((item) => item.organization.id).toSorted()).toEqual(['org_a', 'org_b', 'org_c']);
    const refunded = await context.salesPurchases.export({ status: 'refunded', query: 'acme' });
    expect(refunded.map((item) => [item.organization.name, item.management])).toEqual([
      ['Acme Studio', 'AUTONOMOUS'],
    ]);
    expect(await context.salesPurchases.export({ productKey: 'UNKNOWN' })).toEqual([]);
  });
});

describe('Price.monthlyAmount', () => {
  it('brings a recurring price to a month for a quantity, nothing for a one-time price', async () => {
    const context = setup();
    const prices = await pro(context);
    expect(prices.monthly.monthlyAmount(2)).toBe(5800);
    expect(prices.yearly.monthlyAmount(1)).toBe(2417);
    const pack = await context.addPrice.execute({
      productKey: 'PRO',
      type: 'one_time',
      amount: 900,
      currency: 'EUR',
    });
    expect(pack.price.monthlyAmount(1)).toBeNull();
  });
});

// PRO for org_x (renewing) and org_y (canceled at the end of its period).
async function twoOrganizations(context: Context) {
  const prices = await pro(context);
  const renewing = await context.subscribe.execute({
    organizationId: 'org_x',
    productKey: 'PRO',
    priceId: prices.monthly.id,
  });
  const ending = await context.subscribe.execute({
    organizationId: 'org_y',
    productKey: 'PRO',
    priceId: prices.monthly.id,
  });
  await context.cancel.execute({
    subscriptionId: ending.subscription.id,
    effective: 'END_OF_PERIOD',
  });
  return { renewing: renewing.subscription.id, ending: ending.subscription.id };
}

describe('RenewDueSubscriptions', () => {
  it('renews and ends due autonomous subscriptions without a read', async () => {
    const context = setup();
    const { renewing, ending } = await twoOrganizations(context);
    expect(await context.sweep.execute()).toEqual({ synced: 0, failed: [] });

    context.travel(31);
    expect(await context.sweep.execute()).toEqual({ synced: 2, failed: [] });
    expect(context.store.subscriptions.get(renewing)).toMatchObject({
      status: 'active',
      currentPeriodStart: new Date('2026-02-12T00:00:00Z'),
      currentPeriodEnd: new Date('2026-03-12T00:00:00Z'),
    });
    expect(context.store.subscriptions.get(ending)).toMatchObject({ status: 'ended' });
    expect(await context.sweep.execute()).toEqual({ synced: 0, failed: [] });
  });

  it('gives the group default product once a canceled subscription ends', async () => {
    const context = setup();
    const { ending } = await twoOrganizations(context);
    const free = await productIn(context, 'FREE', 'main', 0, 0);
    await context.updateGroup.execute({
      groupKey: 'main',
      defaultProduct: { productKey: 'FREE', priceId: free.id },
    });
    context.travel(31);
    await context.sweep.execute();
    const live = [...context.store.subscriptions.values()].filter(
      (state) => state.organizationId === 'org_y' && state.status !== 'ended',
    );
    expect(context.store.subscriptions.get(ending)).toMatchObject({ status: 'ended' });
    expect(live).toEqual([expect.objectContaining({ priceId: free.id })]);
  });

  it('keeps sweeping the other organizations when one fails', async () => {
    const context = setup();
    const { ending } = await twoOrganizations(context);
    context.travel(31);
    const failure = new Error('locked');
    const store = Object.assign(Object.create(context.store) as typeof context.store, {
      forOrganization: <T>(
        organizationId: string,
        work: Parameters<typeof context.store.forOrganization<T>>[1],
      ) =>
        organizationId === 'org_x'
          ? Promise.reject(failure)
          : context.store.forOrganization(organizationId, work),
    });
    const sweep = new RenewDueSubscriptions(store, context.engine, context.clock);
    expect(await sweep.execute()).toEqual({
      synced: 1,
      failed: [{ organizationId: 'org_x', error: failure }],
    });
    expect(context.store.subscriptions.get(ending)).toMatchObject({ status: 'ended' });
  });
});
