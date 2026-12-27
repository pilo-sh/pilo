import { describe, expect, it } from 'vitest';
import {
  BillingInvalidError,
  CheckoutLinkNotFoundError,
  CheckoutLinkUnusableError,
  BillingPortalNotConfiguredError,
  NoBillingCustomerError,
  ChangeNotAllowedError,
  ProviderPriceNotMappedError,
  CheckoutMismatchError,
  NotPayableError,
  PermissionDeniedError,
  PromotionCodeInvalidError,
  SubscriptionNotFoundError,
} from '../domain/errors.js';
import type { WebhookEventKind } from '../domain/billing.types.js';
import { Discount } from '../domain/discount.js';
import { PromotionCode } from '../domain/promotion-code.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import { BillingAccess } from './billing-access.js';
import { CancelBillingSubscription } from './cancel-billing-subscription.js';
import { ChangeSubscriptionPlan } from './change-subscription-plan.js';
import { ConfigureBillingProvider } from './configure-billing-provider.js';
import { CheckoutLink } from '../domain/checkout-link.js';
import { CreateCheckout } from './create-checkout.js';
import { Discounts } from './discounts.js';
import { ListSubscriptionDiscounts } from './list-subscription-discounts.js';
import { ExpirePaymentGrace } from './expire-payment-grace.js';
import { GetCheckout } from './get-checkout.js';
import { ListBillingSubscriptions } from './list-billing-subscriptions.js';
import { OpenBillingPortal } from './open-billing-portal.js';
import { ResumeBillingSubscription } from './resume-billing-subscription.js';
import { ProviderAccess } from './provider-access.js';
import { PutPriceMapping } from './put-price-mapping.js';
import { SubscriptionLifecycle } from './subscription-lifecycle.js';
import { SyncCheckout } from './sync-checkout.js';
import { SyncSubscription } from './sync-subscription.js';
import {
  FakeCatalogSales,
  FakeCipher,
  FakeProviderWorld,
  InMemoryBillingSettings,
  InMemoryCatalogProducts,
  InMemoryCheckoutLinks,
  InMemoryCatalogPrices,
  InMemoryPeople,
  InMemoryPriceMappings,
  InMemoryProviderConfigurations,
  InMemoryDiscounts,
  InMemorySales,
  RecordingQueue,
} from './testing.js';
import { UpdateBillingSettings } from './update-billing-settings.js';

// The first page of a list, as the API asks it by default.
const FIRST_PAGE = { limit: 100 };

const now = new Date('2026-10-05T10:00:00Z');
// Moves forward in the subscription scenarios; every setup starts again from `now`.
let current = now;
const clock = () => current;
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
  productId: 'prd_pack',
  productName: '5000 credits',
  revisionId: 'prv_pack_1',
  priceId: 'prc_pack',
  type: 'one_time' as const,
  amount: 2000,
  currency: 'EUR',
  interval: null,
  intervalCount: 1,
  trialDays: null,
};
const PRO_MONTHLY = {
  type: 'recurring' as const,
  amount: 2900,
  currency: 'EUR',
  interval: 'month' as const,
  intervalCount: 1,
  active: true,
};
const PRO_SALE = {
  sellable: true as const,
  productId: 'prd_pro',
  productName: 'Pro',
  revisionId: 'prv_pro_1',
  priceId: 'prc_pro',
  type: 'recurring' as const,
  amount: 2900,
  currency: 'EUR',
  interval: 'month' as const,
  intervalCount: 1,
  trialDays: null as number | null,
};
const TEAM_MONTHLY = { ...PRO_MONTHLY, amount: 9900 };
const day = (iso: string) => new Date(`${iso}T10:00:00Z`);

async function setup() {
  current = now;
  const configurations = new InMemoryProviderConfigurations();
  const world = new FakeProviderWorld();
  world.accounts.set('sk_acme', 'acct_acme');
  world.prices
    .set('price_pack', PACK)
    .set('price_pro', PRO_MONTHLY)
    .set('price_team', TEAM_MONTHLY)
    .set('price_solo', PRO_MONTHLY);
  const cipher = new FakeCipher();
  const providers = new ProviderAccess(configurations, world, cipher);
  const settings = new InMemoryBillingSettings();
  const mappings = new InMemoryPriceMappings();
  const catalogPrices = new InMemoryCatalogPrices();
  catalogPrices.prices
    .set('prc_pack', PACK)
    .set('prc_pro', PRO_MONTHLY)
    .set('prc_team', TEAM_MONTHLY);
  const catalog = new FakeCatalogSales();
  catalog.sales.set('prc_pack', SALE).set('prc_pro', PRO_SALE);
  const discounts = new InMemoryDiscounts();
  const links = new InMemoryCheckoutLinks();
  const store = new InMemorySales(discounts);
  const people = new InMemoryPeople();
  people.people.set('ada', { accountId: 'usr_ada', email: 'ada@x.test', hasAccess: true });
  people.people.set('bob', { accountId: 'usr_bob', email: 'bob@x.test', hasAccess: true });
  people.memberships.set('org_1:usr_ada', ['billing.manage']);
  people.memberships.set('org_1:usr_bob', []);
  const access = new BillingAccess(people, people);
  await new ConfigureBillingProvider(configurations, world, cipher, clock).execute({
    key: 'stripe-main',
    provider: 'stripe',
    apiSecret: 'sk_acme',
    webhookSecret: 'whsec',
  });
  await new UpdateBillingSettings(settings, clock).execute({
    successUrlTemplate: 'https://app.test/billing/done?checkout={checkoutId}',
    cancelUrlTemplate: 'https://app.test/billing',
    gracePeriodDays: 3,
  });
  await new PutPriceMapping(providers, mappings, catalogPrices, clock).execute({
    catalogPriceId: 'prc_pack',
    externalPriceId: 'price_pack',
  });
  await new PutPriceMapping(providers, mappings, catalogPrices, clock).execute({
    catalogPriceId: 'prc_pro',
    externalPriceId: 'price_pro',
  });
  await new PutPriceMapping(providers, mappings, catalogPrices, clock).execute({
    catalogPriceId: 'prc_team',
    externalPriceId: 'price_team',
  });
  const configurationId = configurations.rows[0]!.id;
  const queue = new RecordingQueue();
  const lifecycle = new SubscriptionLifecycle({ store, catalog, queue, settings, clock });
  const sync = new SyncCheckout({
    configurations,
    registry: world,
    cipher,
    store,
    catalog,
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
  const providerEvent = (externalObjectId: string, kind: WebhookEventKind) =>
    WebhookEvent.receive({
      id: 'bwe_x',
      providerConfigurationId: configurationId,
      externalEventId: `evt_${Math.random()}`,
      type: 'provider.event',
      kind,
      externalObjectId,
      now: current,
    });
  return {
    world,
    store,
    catalog,
    mappings,
    queue,
    list: new ListBillingSubscriptions(access, store),
    settings,
    portal: new OpenBillingPortal({
      access,
      configurations,
      registry: world,
      cipher,
      settings,
      store,
    }),
    change: new ChangeSubscriptionPlan({
      access,
      configurations,
      registry: world,
      cipher,
      mappings,
      catalog,
      store,
      queue,
      clock,
    }),
    cancel: new CancelBillingSubscription({
      access,
      configurations,
      registry: world,
      cipher,
      settings,
      store,
      queue,
      clock,
    }),
    resume: new ResumeBillingSubscription({
      access,
      configurations,
      registry: world,
      cipher,
      store,
      queue,
      clock,
    }),
    grace: new ExpirePaymentGrace({
      configurations,
      registry: world,
      cipher,
      store,
      lifecycle,
      prices: catalogPrices,
      clock,
    }),
    // A provider event about a subscription (renewal, failure, end), as the inbox keeps it.
    subscriptionEvent: (externalSubscriptionId: string) =>
      syncSubscription.fromEvent(providerEvent(externalSubscriptionId, 'SUBSCRIPTION_UPDATED')),
    discounts,
    links,
    catalogPrices,
    create: new CreateCheckout({
      access,
      providers,
      settings,
      mappings,
      catalog,
      store,
      discounts,
      links,
      clock,
    }),
    get: new GetCheckout(access, store),
    // A provider event about a session, as the inbox keeps it.
    event: (
      sessionId: string,
      kind: 'CHECKOUT_UPDATED' | 'CHECKOUT_PAYMENT_FAILED' = 'CHECKOUT_UPDATED',
    ) => sync.execute(providerEvent(sessionId, kind)),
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
      productRevisionId: 'prv_pack_1',
      interval: null,
      intervalCount: null,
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
      expect.objectContaining({ revisionId: 'prv_pack_1', priceId: 'prc_pack', quantity: 1 }),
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
    context.catalog.sales.set('prc_pack', { ...SALE, revisionId: 'prv_pack_2' });
    await context.create.execute(buy);
    context.world.pay('cs_1');
    context.world.pay('cs_2');
    await context.event('cs_1');
    await context.event('cs_2');
    expect([...context.catalog.recorded.values()].map((record) => record.revisionId)).toEqual([
      'prv_pack_1',
      'prv_pack_2',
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
    context.world.sessions.get('cs_2')!.status = 'EXPIRED';
    await context.event('cs_2');
    expect(context.store.checkouts.get(expired.id)?.status).toBe('EXPIRED');
    await expect(context.event('cs_unknown')).resolves.toBeUndefined();
  });

  it('only sells mapped prices, to billing managers', async () => {
    const context = await setup();
    await expect(context.create.execute({ ...buy, sessionToken: 'bob' })).rejects.toThrow(
      PermissionDeniedError,
    );
    await expect(context.create.execute({ ...buy, priceId: 'prc_none' })).rejects.toThrow(
      new NotPayableError('PRICE_NOT_FOUND'),
    );
    context.catalog.sales.set('prc_other', { ...SALE, priceId: 'prc_other' });
    await expect(context.create.execute({ ...buy, priceId: 'prc_other' })).rejects.toThrow(
      new NotPayableError('PRICE_NOT_MAPPED'),
    );
    expect(context.store.checkouts.size).toBe(0);
  });
});

const subscribe = { sessionToken: 'ada', organizationId: 'org_1', priceId: 'prc_pro' };
const FIRST = { start: day('2026-10-05'), end: day('2026-11-05') };
const SECOND = { start: day('2026-11-05'), end: day('2026-12-05') };

// Subscribes and pays the first period: one billing subscription, linked to its catalog one.
async function subscribed(context: Awaited<ReturnType<typeof setup>>) {
  const checkout = await context.create.execute(subscribe);
  expect(checkout.toState()).toMatchObject({
    mode: 'subscription',
    externalSessionId: 'cs_1',
    // Its billing interval, frozen with the sale (#217).
    interval: 'month',
    intervalCount: 1,
  });
  context.world.pay('cs_1', FIRST);
  await context.event('cs_1');
  const {
    items: [subscription],
  } = await context.list.execute({
    sessionToken: 'ada',
    organizationId: 'org_1',
    page: FIRST_PAGE,
  });
  return subscription!;
}

describe('paid subscriptions (D3)', () => {
  it('reads the paid subscriptions one page at a time, oldest first', async () => {
    const context = await setup();
    const first = await subscribed(context);
    // Four more of the same organization, a minute apart, and one of another organization.
    for (let index = 1; index <= 4; index += 1) {
      context.store.subscriptions.set(`bsb_more_${index}`, {
        ...first.toState(),
        id: `bsb_more_${index}`,
        checkoutId: `chk_more_${index}`,
        createdAt: new Date(first.toState().createdAt.getTime() + index * 60_000),
      });
    }
    context.store.subscriptions.set('bsb_other', {
      ...first.toState(),
      id: 'bsb_other',
      organizationId: 'org_other',
      checkoutId: 'chk_other',
    });
    const input = { sessionToken: 'ada', organizationId: 'org_1' };
    const page = await context.list.execute({ ...input, page: { limit: 2 } });
    expect(page.items.map((subscription) => subscription.id)).toEqual([first.id, 'bsb_more_1']);
    // The limit and the place reached the store, which reads no more.
    expect(context.store.lastPageRequest).toEqual({ limit: 2 });
    const second = await context.list.execute({
      ...input,
      page: { limit: 2, after: { key: page.next! } },
    });
    expect(second.items.map((subscription) => subscription.id)).toEqual([
      'bsb_more_2',
      'bsb_more_3',
    ]);
    // A cursor of the API 0.4.0 named a subscription, removed since or not.
    const old = await context.list.execute({
      ...input,
      page: { limit: 2, after: { id: 'bsb_more_3', rank: 3 } },
    });
    expect(old).toEqual({ items: [expect.objectContaining({ id: 'bsb_more_4' })], next: null });
    context.store.subscriptions.delete('bsb_more_3');
    const gone = await context.list.execute({
      ...input,
      page: { limit: 2, after: { id: 'bsb_more_3', rank: 3 } },
    });
    expect(gone.items.map((subscription) => subscription.id)).toEqual(['bsb_more_4']);
  });

  it('starts on the first payment and advances only on periods the provider confirms', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    expect(subscription.toState()).toMatchObject({
      status: 'ACTIVE',
      externalSubscriptionId: 'sub_cs_1',
      catalogSubscriptionId: `sub_${subscription.id}`,
      currentPeriodEnd: FIRST.end,
    });
    expect(context.catalog.subscriptions.get(subscription.id)).toEqual({
      priceId: 'prc_pro',
      quantity: 1,
      periods: [FIRST],
      changes: [],
      ended: false,
    });
    // Replaying the checkout or the subscription events changes nothing.
    await context.event('cs_1');
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.size).toBe(1);
    expect(context.catalog.subscriptions.get(subscription.id)?.periods).toEqual([FIRST]);
    // The period date passes: nothing advances until the provider confirms the renewal.
    current = day('2026-11-06');
    await context.subscriptionEvent('sub_cs_1');
    expect(context.catalog.subscriptions.get(subscription.id)?.periods).toEqual([FIRST]);
    context.world.renew('sub_cs_1', SECOND);
    await context.subscriptionEvent('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    expect(context.catalog.subscriptions.get(subscription.id)?.periods).toEqual([FIRST, SECOND]);
  });

  it('waits for the renewal to be paid: an opened next period advances nothing', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    current = SECOND.start;
    // The provider opened the next period and its invoice, not charged yet.
    context.world.renew('sub_cs_1', SECOND, false);
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      status: 'ACTIVE',
      currentPeriodEnd: FIRST.end,
    });
    expect(context.catalog.subscriptions.get(subscription.id)?.periods).toEqual([FIRST]);
    // Charged: the period advances, once.
    context.world.subscriptions.get('sub_cs_1')!.currentPeriodPaid = true;
    await context.subscriptionEvent('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    expect(context.catalog.subscriptions.get(subscription.id)?.periods).toEqual([FIRST, SECOND]);
  });

  it('counts grace from the paid period when the opened one fails', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    current = SECOND.start;
    context.world.renew('sub_cs_1', SECOND, false);
    await context.subscriptionEvent('sub_cs_1');
    context.world.failRenewal('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      status: 'PAST_DUE',
      currentPeriodEnd: FIRST.end,
    });
    expect(context.catalog.subscriptions.get(subscription.id)?.periods).toEqual([FIRST]);
    expect([...context.store.actions.values()]).toEqual([
      expect.objectContaining({ executeAt: day('2026-11-08') }),
    ]);
  });

  it('keeps rights during grace, then the provider ends it before billing and the catalog', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    current = day('2026-11-05');
    context.world.failRenewal('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    // Replayed failures plan the grace once, from the end of the paid period.
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)?.status).toBe('PAST_DUE');
    expect(context.catalog.subscriptions.get(subscription.id)?.ended).toBe(false);
    const [action] = [...context.store.actions.values()];
    expect(context.store.actions.size).toBe(1);
    expect(action).toMatchObject({ status: 'PENDING', executeAt: day('2026-11-08') });
    expect(context.queue.jobs.at(-1)).toEqual({
      name: 'billing.payment-grace-expired',
      data: { organizationId: 'org_1', actionId: action!.id },
    });
    expect(context.queue.options.at(-1)).toEqual({
      startAfter: day('2026-11-08'),
      singletonKey: action!.id,
    });
    // Grace expires, still unpaid: the provider ends it, billing then the catalog follow.
    current = day('2026-11-08');
    await context.grace.execute({ organizationId: 'org_1', actionId: action!.id });
    expect(context.world.cancellations).toEqual([
      { externalSubscriptionId: 'sub_cs_1', atPeriodEnd: false },
    ]);
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      status: 'ENDED',
      endReason: 'PAYMENT_FAILURE',
    });
    expect(context.store.actions.get(action!.id)?.status).toBe('DONE');
    expect(context.catalog.subscriptions.get(subscription.id)?.ended).toBe(true);
    // A late or repeated job does nothing.
    await context.grace.execute({ organizationId: 'org_1', actionId: action!.id });
    expect(context.world.cancellations).toHaveLength(1);
  });

  it('cancels the grace when the provider recovers the payment', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    current = day('2026-11-05');
    context.world.failRenewal('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    const [action] = [...context.store.actions.values()];
    // The provider's retry succeeds: the next period is paid.
    context.world.renew('sub_cs_1', SECOND);
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)?.status).toBe('ACTIVE');
    expect(context.store.actions.get(action!.id)?.status).toBe('CANCELLED');
    expect(context.catalog.subscriptions.get(subscription.id)?.periods).toEqual([FIRST, SECOND]);
    // The job still fires: the provider is never asked to end it.
    current = day('2026-11-08');
    await context.grace.execute({ organizationId: 'org_1', actionId: action!.id });
    expect(context.world.cancellations).toEqual([]);
    expect(context.catalog.subscriptions.get(subscription.id)?.ended).toBe(false);
  });

  it('a recovery found when the grace expires cancels the end', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    current = day('2026-11-05');
    context.world.failRenewal('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    const [action] = [...context.store.actions.values()];
    // Paid at the provider, but its event is not processed yet.
    context.world.renew('sub_cs_1', SECOND);
    current = day('2026-11-08');
    await context.grace.execute({ organizationId: 'org_1', actionId: action!.id });
    expect(context.world.cancellations).toEqual([]);
    expect(context.store.subscriptions.get(subscription.id)?.status).toBe('ACTIVE');
    expect(context.store.actions.get(action!.id)?.status).toBe('CANCELLED');
    expect(context.catalog.subscriptions.get(subscription.id)).toMatchObject({
      periods: [FIRST, SECOND],
      ended: false,
    });
  });

  it('cancels at the provider first; rights end only once it confirms', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    const cancel = {
      sessionToken: 'ada',
      organizationId: 'org_1',
      subscriptionId: subscription.id,
    };
    await expect(context.cancel.execute({ ...cancel, sessionToken: 'bob' })).rejects.toThrow(
      PermissionDeniedError,
    );
    await expect(context.cancel.execute({ ...cancel, organizationId: 'org_2' })).rejects.toThrow();
    await expect(context.cancel.execute({ ...cancel, subscriptionId: 'bsb_x' })).rejects.toThrow(
      SubscriptionNotFoundError,
    );
    // The instance default: at the end of the paid period.
    await context.cancel.execute(cancel);
    expect(context.world.cancellations).toEqual([
      { externalSubscriptionId: 'sub_cs_1', atPeriodEnd: true },
    ]);
    expect(context.queue.jobs.at(-1)).toEqual({
      name: 'billing.sync-subscription',
      data: {
        providerConfigurationId: subscription.toState().providerConfigurationId,
        externalSubscriptionId: 'sub_cs_1',
      },
    });
    // The worker syncs: still paid until the period ends.
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      status: 'ACTIVE',
      cancelAtPeriodEnd: true,
    });
    expect(context.catalog.subscriptions.get(subscription.id)?.ended).toBe(false);
    // Why (#533): kept with the subscription and passed on to the provider.
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      cancellationReason: null,
    });
    await context.cancel.execute({
      ...cancel,
      cancellation: { reason: 'TOO_EXPENSIVE', comment: ' cheaper elsewhere ' },
    });
    expect(context.world.cancellations.at(-1)).toEqual({
      externalSubscriptionId: 'sub_cs_1',
      atPeriodEnd: true,
      cancellation: { reason: 'TOO_EXPENSIVE', comment: ' cheaper elsewhere ' },
    });
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      cancellationReason: 'TOO_EXPENSIVE',
      cancellationComment: 'cheaper elsewhere',
    });
    // The provider ends it at the period end.
    current = FIRST.end;
    context.world.subscriptions.get('sub_cs_1')!.status = 'ended';
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      status: 'ENDED',
      endReason: 'USER_CANCELLED',
    });
    expect(context.catalog.subscriptions.get(subscription.id)?.ended).toBe(true);
    await expect(context.cancel.execute(cancel)).rejects.toThrow(BillingInvalidError);
  });

  it('keeps a subscription set to end, at the provider first (#520)', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    const input = { sessionToken: 'ada', organizationId: 'org_1', subscriptionId: subscription.id };
    // Not set to end: nothing to resume, the provider is not asked.
    await expect(context.resume.execute(input)).rejects.toThrow(BillingInvalidError);
    await context.cancel.execute(input);
    await context.subscriptionEvent('sub_cs_1');
    await expect(context.resume.execute({ ...input, sessionToken: 'bob' })).rejects.toThrow(
      PermissionDeniedError,
    );
    await context.resume.execute(input);
    expect(context.world.resumptions).toEqual(['sub_cs_1']);
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      endRequestedFor: null,
    });
    expect(context.queue.jobs.at(-1)).toMatchObject({ name: 'billing.sync-subscription' });
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      status: 'ACTIVE',
      cancelAtPeriodEnd: false,
    });
    // Ended by the provider later on: its own decision, not the earlier request.
    context.world.subscriptions.get('sub_cs_1')!.status = 'ended';
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      status: 'ENDED',
      endReason: 'PROVIDER_CANCELLED',
    });
    await expect(context.resume.execute(input)).rejects.toThrow(BillingInvalidError);
  });

  it('an end decided at the provider ends billing then the catalog', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    context.world.subscriptions.get('sub_cs_1')!.status = 'ended';
    await context.subscriptionEvent('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      status: 'ENDED',
      endReason: 'PROVIDER_CANCELLED',
    });
    expect(context.catalog.subscriptions.get(subscription.id)?.ended).toBe(true);
  });
});

const UPGRADE = {
  allowed: true as const,
  productName: 'Team',
  revisionId: 'prv_team_1',
  priceId: 'prc_team',
  quantity: 1,
  isUpgrade: true,
  timing: 'IMMEDIATE' as const,
};

describe('plan changes (D4)', () => {
  it('asks the provider first; the catalog changes once the prorated invoice is paid', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    context.catalog.changeAnswers.set('prc_team', UPGRADE);
    const input = { ...subscribe, subscriptionId: subscription.id, priceId: 'prc_team' };
    const requested = await context.change.execute(input);
    expect(requested.toState().pendingChange).toMatchObject({
      catalogPriceId: 'prc_team',
      revisionId: 'prv_team_1',
      timing: 'IMMEDIATE',
    });
    expect(context.world.changes).toEqual([
      {
        externalSubscriptionId: 'sub_cs_1',
        externalPriceId: 'price_team',
        quantity: 1,
        timing: 'IMMEDIATE',
      },
    ]);
    expect(context.queue.jobs.at(-1)?.name).toBe('billing.sync-subscription');
    // Nothing in the catalog before the worker re-reads the provider.
    expect(context.catalog.subscriptions.get(subscription.id)?.changes).toEqual([]);
    await context.subscriptionEvent('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    expect(context.catalog.subscriptions.get(subscription.id)).toMatchObject({
      priceId: 'prc_team',
      periods: [FIRST],
      changes: [{ at: 'NOW', priceId: 'prc_team', revisionId: 'prv_team_1', quantity: 1 }],
    });
    expect(context.store.subscriptions.get(subscription.id)).toMatchObject({
      catalogPriceId: 'prc_team',
      quantity: 1,
      pendingChange: null,
    });
  });

  it('changes nothing while the prorated invoice is unpaid', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    context.catalog.changeAnswers.set('prc_team', UPGRADE);
    context.world.declineProrations = true;
    await context.change.execute({
      ...subscribe,
      subscriptionId: subscription.id,
      priceId: 'prc_team',
    });
    await context.subscriptionEvent('sub_cs_1');
    expect(context.catalog.subscriptions.get(subscription.id)?.changes).toEqual([]);
    expect(context.store.subscriptions.get(subscription.id)?.catalogPriceId).toBe('prc_pro');
    // The renewal comes without it: the request is over.
    context.world.renew('sub_cs_1', SECOND);
    await context.subscriptionEvent('sub_cs_1');
    expect(context.store.subscriptions.get(subscription.id)?.pendingChange).toBeNull();
    expect(context.catalog.subscriptions.get(subscription.id)?.changes).toEqual([]);
  });

  it('applies a NEXT_PERIOD change with the renewal, and a quantity change now', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    context.catalog.changeAnswers.set('prc_team', UPGRADE);
    await context.change.execute({
      ...subscribe,
      subscriptionId: subscription.id,
      priceId: 'prc_team',
      effective: 'NEXT_PERIOD',
    });
    await context.subscriptionEvent('sub_cs_1');
    expect(context.catalog.subscriptions.get(subscription.id)?.changes).toEqual([]);
    current = SECOND.start;
    context.world.renew('sub_cs_1', SECOND);
    await context.subscriptionEvent('sub_cs_1');
    expect(context.catalog.subscriptions.get(subscription.id)).toMatchObject({
      periods: [FIRST, SECOND],
      changes: [{ at: 'RENEWAL', priceId: 'prc_team', revisionId: 'prv_team_1', quantity: 1 }],
    });
    // Three seats of the same price, now.
    context.catalog.changeAnswers.set('prc_team', { ...UPGRADE, quantity: 3 });
    await context.change.execute({
      ...subscribe,
      subscriptionId: subscription.id,
      priceId: 'prc_team',
      quantity: 3,
    });
    await context.subscriptionEvent('sub_cs_1');
    expect(context.catalog.subscriptions.get(subscription.id)?.changes.at(-1)).toEqual({
      at: 'NOW',
      priceId: 'prc_team',
      revisionId: 'prv_team_1',
      quantity: 3,
    });
  });

  it('refuses before any provider call', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    const change = (priceId: string, sessionToken = 'ada') =>
      context.change.execute({
        ...subscribe,
        sessionToken,
        subscriptionId: subscription.id,
        priceId,
      });
    await expect(change('prc_team', 'bob')).rejects.toThrow(PermissionDeniedError);
    context.catalog.changeAnswers.set('prc_other', { allowed: false, reason: 'NOT_SAME_GROUP' });
    await expect(change('prc_other')).rejects.toThrow(new ChangeNotAllowedError('NOT_SAME_GROUP'));
    context.catalog.changeAnswers.set('prc_unmapped', { ...UPGRADE, priceId: 'prc_unmapped' });
    await expect(change('prc_unmapped')).rejects.toThrow(
      new ChangeNotAllowedError('PRICE_NOT_MAPPED'),
    );
    context.catalog.changeAnswers.set('prc_team', UPGRADE);
    context.world.failRenewal('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    await expect(change('prc_team')).rejects.toThrow(new ChangeNotAllowedError('PAST_DUE'));
    context.world.renew('sub_cs_1', SECOND);
    await context.subscriptionEvent('sub_cs_1');
    await context.cancel.execute({ ...subscribe, subscriptionId: subscription.id });
    await expect(change('prc_team')).rejects.toThrow(new ChangeNotAllowedError('ENDING'));
    expect(context.world.changes).toEqual([]);
  });

  it('follows a change made at the provider, and fails visibly on an unmapped price', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    // Changed from the provider's dashboard: the current revision of the price's product applies.
    context.world.subscriptions.get('sub_cs_1')!.externalPriceId = 'price_team';
    await context.subscriptionEvent('sub_cs_1');
    expect(context.catalog.subscriptions.get(subscription.id)?.changes).toEqual([
      { at: 'NOW', priceId: 'prc_team', quantity: 1 },
    ]);
    context.world.subscriptions.get('sub_cs_1')!.externalPriceId = 'price_solo';
    await expect(context.subscriptionEvent('sub_cs_1')).rejects.toThrow(
      ProviderPriceNotMappedError,
    );
  });
});

// The revenue journal (#181): [kind, currency, collected, MRR change], in the order recorded.
const journal = (context: Awaited<ReturnType<typeof setup>>) =>
  [...context.store.revenue.values()].map((entry) => [
    entry.kind,
    entry.currency,
    entry.collected,
    entry.mrrChange,
  ]);

describe('revenue journal (#181)', () => {
  it('records a paid purchase once, whatever the events', async () => {
    const context = await setup();
    await context.create.execute(buy);
    context.world.pay('cs_1');
    await context.event('cs_1');
    await context.event('cs_1');
    expect(journal(context)).toEqual([['PURCHASE_PAID', 'EUR', 2000, 0]]);
    expect([...context.store.revenue.values()][0]).toMatchObject({
      organizationId: 'org_1',
      billingPurchaseId: expect.stringMatching(/^bpu_/),
      billingSubscriptionId: null,
      id: expect.stringMatching(/^bre_/),
    });
  });

  it('follows a subscription: start, paid renewal, cancellation, end', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    current = SECOND.start;
    context.world.renew('sub_cs_1', SECOND);
    await context.subscriptionEvent('sub_cs_1');
    // Replays record nothing more.
    await context.subscriptionEvent('sub_cs_1');
    await context.event('cs_1');
    await context.cancel.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      subscriptionId: subscription.id,
    });
    await context.subscriptionEvent('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    current = SECOND.end;
    context.world.subscriptions.get('sub_cs_1')!.status = 'ended';
    await context.subscriptionEvent('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    expect(journal(context)).toEqual([
      ['SUBSCRIPTION_STARTED', 'EUR', 2900, 2900],
      ['SUBSCRIPTION_PAID', 'EUR', 2900, 0],
      ['SUBSCRIPTION_CANCELED', 'EUR', 0, 0],
      ['SUBSCRIPTION_ENDED', 'EUR', 0, -2900],
    ]);
    expect(
      [...context.store.revenue.values()].every(
        (entry) => entry.billingSubscriptionId === subscription.id,
      ),
    ).toBe(true);
    expect([...context.store.revenue.values()][1]?.externalInvoiceId).toBe(
      `in_sub_cs_1_${SECOND.start.getTime()}`,
    );
  });

  it('records nothing for a renewal not paid yet, and the end of an exhausted grace', async () => {
    const context = await setup();
    await subscribed(context);
    current = day('2026-11-05');
    context.world.renew('sub_cs_1', SECOND, false);
    context.world.failRenewal('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    const [action] = [...context.store.actions.values()];
    current = day('2026-11-08');
    await context.grace.execute({ organizationId: 'org_1', actionId: action!.id });
    await context.grace.execute({ organizationId: 'org_1', actionId: action!.id });
    expect(journal(context)).toEqual([
      ['SUBSCRIPTION_STARTED', 'EUR', 2900, 2900],
      ['SUBSCRIPTION_ENDED', 'EUR', 0, -2900],
    ]);
  });

  it('records plan changes as MRR moves: now, at the renewal, by quantity', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    context.catalog.changeAnswers.set('prc_team', UPGRADE);
    await context.change.execute({
      ...subscribe,
      subscriptionId: subscription.id,
      priceId: 'prc_team',
      effective: 'NEXT_PERIOD',
    });
    await context.subscriptionEvent('sub_cs_1');
    current = SECOND.start;
    context.world.renew('sub_cs_1', SECOND, true, 9900);
    await context.subscriptionEvent('sub_cs_1');
    context.catalog.changeAnswers.set('prc_team', { ...UPGRADE, quantity: 3 });
    current = day('2026-11-10');
    await context.change.execute({
      ...subscribe,
      subscriptionId: subscription.id,
      priceId: 'prc_team',
      quantity: 3,
    });
    await context.subscriptionEvent('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    expect(journal(context)).toEqual([
      ['SUBSCRIPTION_STARTED', 'EUR', 2900, 2900],
      ['SUBSCRIPTION_CHANGED', 'EUR', 0, 7000],
      ['SUBSCRIPTION_PAID', 'EUR', 9900, 0],
      ['SUBSCRIPTION_CHANGED', 'EUR', 0, 19_800],
    ]);
  });
});

describe('customer portal (D5)', () => {
  it('opens the provider portal for billing managers of an organization that pays', async () => {
    const context = await setup();
    const open = (sessionToken = 'ada') =>
      context.portal.execute({ sessionToken, organizationId: 'org_1' });
    await expect(open()).rejects.toThrow(BillingPortalNotConfiguredError);
    await new UpdateBillingSettings(context.settings, clock).execute({
      portalReturnUrlTemplate: 'https://app.test/o/{organizationId}/billing',
    });
    // Never paid: the provider knows no customer.
    await expect(open()).rejects.toThrow(NoBillingCustomerError);
    await subscribed(context);
    await expect(open('bob')).rejects.toThrow(PermissionDeniedError);
    await expect(open()).resolves.toEqual({ url: 'https://portal.example.test/cus_1' });
    expect(context.world.portalSessions).toEqual([
      {
        externalCustomerId: 'cus_1',
        returnUrl: 'https://app.test/o/org_1/billing',
        cancellation: 'END_OF_PERIOD',
      },
    ]);
    // Nothing changed: the portal acts through provider events only.
    expect(context.store.subscriptions.size).toBe(1);
    expect(context.queue.jobs.filter((job) => job.name === 'billing.sync-subscription')).toEqual(
      [],
    );
  });

  it('opens it for the admin, with no session, under the same conditions (#519)', async () => {
    const context = await setup();
    const open = (organizationId = 'org_1') => context.portal.forAdmin({ organizationId });
    await expect(open()).rejects.toThrow(BillingPortalNotConfiguredError);
    await new UpdateBillingSettings(context.settings, clock).execute({
      portalReturnUrlTemplate: 'https://app.test/o/{organizationId}/billing',
    });
    await expect(open()).rejects.toThrow(NoBillingCustomerError);
    await subscribed(context);
    await expect(open()).resolves.toEqual({ url: 'https://portal.example.test/cus_1' });
    expect(context.world.portalSessions).toEqual([
      {
        externalCustomerId: 'cus_1',
        returnUrl: 'https://app.test/o/org_1/billing',
        cancellation: 'END_OF_PERIOD',
      },
    ]);
    // Another organization has no customer of its own.
    await expect(open('org_2')).rejects.toThrow(NoBillingCustomerError);
  });
});

// A discount and one code for it, as the admin would create them.
async function offer(
  context: Awaited<ReturnType<typeof setup>>,
  discount: Partial<Parameters<typeof Discount.create>[0]>,
  code: Partial<Parameters<typeof PromotionCode.create>[0]> = {},
) {
  const created = Discount.create({
    id: `dsc_${context.discounts.discounts.size + 1}`,
    name: 'Launch',
    percentOff: 25,
    amountOff: null,
    currency: null,
    duration: 'ONCE',
    durationMonths: null,
    productIds: [],
    maxRedemptions: null,
    expiresAt: null,
    now,
    ...discount,
  });
  await context.discounts.insert(created);
  const promotion = PromotionCode.create({
    id: `pco_${context.discounts.promotionCodes.size + 1}`,
    discountId: created.id,
    code: 'LAUNCH',
    maxRedemptions: null,
    expiresAt: null,
    now,
    ...code,
  });
  await context.discounts.insertCode(promotion);
  return { discount: created, code: promotion };
}

async function refusal(context: Awaited<ReturnType<typeof setup>>, input: object) {
  const error = await context.create.execute({ ...buy, ...input }).catch((caught) => caught);
  expect(error).toBeInstanceOf(PromotionCodeInvalidError);
  return (error as PromotionCodeInvalidError).reason;
}

describe('promotion codes at checkout (ADR-017)', () => {
  it('freezes the discount, applies it through a coupon made once, and redeems it once paid', async () => {
    const context = await setup();
    const { discount } = await offer(context, {});
    // Typed without case.
    const checkout = await context.create.execute({ ...buy, promotionCode: 'launch' });
    expect(checkout.toState()).toMatchObject({
      amount: 1500,
      discountAmount: 500,
      discountId: discount.id,
      promotionCode: 'LAUNCH',
    });
    expect(context.world.sessions.get('cs_1')?.amountTotal).toBe(1500);
    expect([...context.world.coupons.keys()]).toEqual([`co_${discount.id}`]);
    expect([...context.store.redemptions.values()]).toEqual([
      expect.objectContaining({ checkoutId: checkout.id, status: 'RESERVED' }),
    ]);

    context.world.pay('cs_1');
    await context.event('cs_1');
    expect(context.store.checkouts.get(checkout.id)?.status).toBe('PAID');
    expect([...context.store.purchases.values()]).toEqual([
      expect.objectContaining({ amount: 1500 }),
    ]);
    expect(context.store.redemptions.get(checkout.id)?.status).toBe('REDEEMED');

    // The coupon is remembered for the configuration: a second checkout asks for none.
    await context.create.execute({ ...buy, promotionCode: 'LAUNCH' });
    expect(context.world.couponRequests).toEqual([`co_${discount.id}`]);
    expect(context.world.sessions.get('cs_2')?.amountTotal).toBe(1500);
  });

  it('refuses a code that may not apply, and creates no checkout', async () => {
    const context = await setup();
    expect(await refusal(context, { promotionCode: 'NOPE' })).toBe('NOT_FOUND');
    const archived = await offer(context, {}, { code: 'OLD' });
    archived.code.archive(now);
    await context.discounts.saveCode(archived.code);
    expect(await refusal(context, { promotionCode: 'OLD' })).toBe('ARCHIVED');
    const ended = await offer(context, { expiresAt: day('2026-10-06') }, { code: 'ENDED' });
    current = day('2026-10-07');
    expect(await refusal(context, { promotionCode: ended.code.toState().code })).toBe('EXPIRED');
    current = now;
    await offer(context, { productIds: ['prd_pro'] }, { code: 'PROONLY' });
    expect(await refusal(context, { promotionCode: 'PROONLY' })).toBe('PRODUCT_NOT_ELIGIBLE');
    await offer(context, { percentOff: null, amountOff: 500, currency: 'USD' }, { code: 'DOLLAR' });
    expect(await refusal(context, { promotionCode: 'DOLLAR' })).toBe('CURRENCY_MISMATCH');
    // The provider takes no free one-time payment.
    await offer(context, { percentOff: 100 }, { code: 'FREE' });
    expect(await refusal(context, { promotionCode: 'FREE' })).toBe('ZERO_AMOUNT');
    expect(context.store.checkouts.size).toBe(0);
    expect(context.store.redemptions.size).toBe(0);
    expect(context.world.sessions.size).toBe(0);
  });

  it('counts pending checkouts against the limits, and frees the place of an expired one', async () => {
    const context = await setup();
    await offer(context, { maxRedemptions: 5 }, { maxRedemptions: 1 });
    const first = await context.create.execute({ ...buy, promotionCode: 'LAUNCH' });
    expect(await refusal(context, { promotionCode: 'LAUNCH' })).toBe('LIMIT_REACHED');

    context.world.sessions.get('cs_1')!.status = 'EXPIRED';
    await context.event('cs_1');
    expect(context.store.checkouts.get(first.id)?.status).toBe('EXPIRED');
    expect(context.store.redemptions.size).toBe(0);
    const second = await context.create.execute({ ...buy, promotionCode: 'LAUNCH' });
    context.world.pay('cs_2');
    await context.event('cs_2');
    expect(context.store.redemptions.get(second.id)?.status).toBe('REDEEMED');
    expect(await refusal(context, { promotionCode: 'LAUNCH' })).toBe('LIMIT_REACHED');
    // The admin sees the counts, of the discount and of its code.
    const [view] = await new Discounts(context.discounts, new InMemoryCatalogProducts()).list();
    expect(view?.redemptions.get(view.discount.id)).toEqual({ redeemed: 1, reserved: 0 });
    expect(view?.redemptions.get(view.codes[0]!.id)).toEqual({ redeemed: 1, reserved: 0 });
  });

  it('starts a subscription a full discount makes free', async () => {
    const context = await setup();
    await offer(context, { percentOff: 100, duration: 'REPEATING', durationMonths: 3 });
    const checkout = await context.create.execute({ ...subscribe, promotionCode: 'LAUNCH' });
    expect(checkout.toState()).toMatchObject({ amount: 0, discountAmount: 2900 });
    context.world.pay('cs_1', FIRST);
    expect(context.world.sessions.get('cs_1')?.paymentStatus).toBe('NO_PAYMENT_REQUIRED');
    await context.event('cs_1');
    expect(context.store.checkouts.get(checkout.id)?.status).toBe('PAID');
    expect(context.store.subscriptions.size).toBe(1);
  });
});

describe('discounted subscriptions (ADR-017 § 3)', () => {
  it('keeps the discount until its months end, and counts MRR after it', async () => {
    const context = await setup();
    const { discount } = await offer(context, {
      percentOff: 50,
      duration: 'REPEATING',
      durationMonths: 1,
    });
    await context.create.execute({ ...subscribe, promotionCode: 'LAUNCH' });
    context.world.pay('cs_1', FIRST);
    await context.event('cs_1');
    const [started] = [...context.store.subscriptions.values()];
    expect(started?.discount).toEqual({
      discountId: discount.id,
      percentOff: 50,
      amountOff: null,
      currency: null,
      endsAt: FIRST.end,
    });
    // The renewal the discount no longer covers is billed in full: the MRR goes back up once.
    current = SECOND.start;
    context.world.renew('sub_cs_1', SECOND);
    await context.subscriptionEvent('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    expect(journal(context)).toEqual([
      ['SUBSCRIPTION_STARTED', 'EUR', 1450, 1450],
      ['SUBSCRIPTION_CHANGED', 'EUR', 0, 1450],
      ['SUBSCRIPTION_PAID', 'EUR', 2900, 0],
    ]);
    const {
      items: [subscription],
    } = await context.list.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      page: FIRST_PAGE,
    });
    expect(subscription?.toState().discount?.discountId).toBe(discount.id);
    // The admin's view: the code, the discount no longer applying, and the full MRR.
    await expect(
      new ListSubscriptionDiscounts(context.store, context.catalogPrices).execute([
        subscription!.toState().catalogSubscriptionId!,
        'sub_unknown',
      ]),
    ).resolves.toEqual([
      expect.objectContaining({
        discountId: discount.id,
        promotionCode: 'LAUNCH',
        percentOff: 50,
        endsAt: FIRST.end,
        active: false,
        mrr: { currency: 'EUR', amount: 2900 },
      }),
    ]);
  });

  it('starts a subscription without a code with no discount', async () => {
    const context = await setup();
    const subscription = await subscribed(context);
    expect(subscription.toState().discount).toBeNull();
  });
});

// A link as the admin would create it.
async function link(
  context: Awaited<ReturnType<typeof setup>>,
  input: Partial<Parameters<typeof CheckoutLink.create>[0]> = {},
) {
  const created = CheckoutLink.create({
    id: `cln_${context.links.rows.size + 1}`,
    name: 'Newsletter',
    catalogPriceId: 'prc_pack',
    quantity: 1,
    promotionCodeId: null,
    successUrlTemplate: null,
    cancelUrlTemplate: null,
    expiresAt: null,
    now,
    ...input,
  });
  await context.links.insert(created);
  return created.toState().token;
}

describe('checkouts from a checkout link (ADR-017 § 4)', () => {
  const fromLink = { sessionToken: 'ada', organizationId: 'org_1' };

  it("sells the link's price and quantity with its code and its return address", async () => {
    const context = await setup();
    const { code } = await offer(context, {});
    const token = await link(context, {
      quantity: 2,
      promotionCodeId: code.id,
      successUrlTemplate: 'https://partner.test/thanks/{checkoutId}',
    });
    const checkout = await context.create.execute({ ...fromLink, checkoutLink: token });
    expect(checkout.toState()).toMatchObject({
      catalogPriceId: 'prc_pack',
      quantity: 2,
      amount: 3000,
      discountAmount: 1000,
      promotionCode: 'LAUNCH',
    });
    expect(context.world.successUrls).toEqual([`https://partner.test/thanks/${checkout.id}`]);
    expect(context.store.redemptions.get(checkout.id)?.status).toBe('RESERVED');
  });

  it('lets the buyer change the quantity and type another code', async () => {
    const context = await setup();
    const { code } = await offer(context, {});
    await offer(context, { percentOff: 50 }, { code: 'HALF' });
    const token = await link(context, { quantity: 2, promotionCodeId: code.id });
    const checkout = await context.create.execute({
      ...fromLink,
      checkoutLink: token,
      quantity: 1,
      promotionCode: 'half',
    });
    expect(checkout.toState()).toMatchObject({ quantity: 1, amount: 1000, promotionCode: 'HALF' });
    expect(context.world.successUrls[0]).toContain('https://app.test/billing/done');
  });

  it('refuses an unknown, archived or expired link, and a code past its limit', async () => {
    const context = await setup();
    await expect(context.create.execute({ ...fromLink, checkoutLink: 'unknown' })).rejects.toThrow(
      CheckoutLinkNotFoundError,
    );
    const archived = CheckoutLink.restore({
      ...CheckoutLink.create({
        id: 'cln_old',
        name: 'Old',
        catalogPriceId: 'prc_pack',
        quantity: 1,
        promotionCodeId: null,
        successUrlTemplate: null,
        cancelUrlTemplate: null,
        expiresAt: null,
        now,
      }).toState(),
      archivedAt: now,
    });
    await context.links.insert(archived);
    await expect(
      context.create.execute({ ...fromLink, checkoutLink: archived.toState().token }),
    ).rejects.toMatchObject(new CheckoutLinkUnusableError('ARCHIVED'));
    const ending = await link(context, { expiresAt: day('2026-10-06') });
    current = day('2026-10-07');
    await expect(
      context.create.execute({ ...fromLink, checkoutLink: ending }),
    ).rejects.toMatchObject(new CheckoutLinkUnusableError('EXPIRED'));
    current = now;

    const { code } = await offer(context, {}, { maxRedemptions: 1 });
    const limited = await link(context, { promotionCodeId: code.id });
    await context.create.execute({ ...fromLink, checkoutLink: limited });
    await expect(
      context.create.execute({ ...fromLink, checkoutLink: limited }),
    ).rejects.toMatchObject(new PromotionCodeInvalidError('LIMIT_REACHED'));
    await expect(context.create.execute({ ...fromLink })).rejects.toThrow(BillingInvalidError);
  });

  it('sells a private product through its link only (#239)', async () => {
    const context = await setup();
    context.catalog.privatePrices.add('prc_pack');
    await expect(context.create.execute(buy)).rejects.toMatchObject(new NotPayableError('PRIVATE'));
    const token = await link(context);
    const checkout = await context.create.execute({ ...fromLink, checkoutLink: token });
    expect(checkout.toState().catalogPriceId).toBe('prc_pack');
  });
});

describe('free trials (#240)', () => {
  const TRIAL = { start: day('2026-10-05'), end: day('2026-10-19') };
  const PAID = { start: day('2026-10-19'), end: day('2026-11-19') };

  // Subscribes to the PRO price with a 14-day trial; the provider confirms the session.
  async function trialing(context: Awaited<ReturnType<typeof setup>>) {
    context.catalog.sales.set('prc_pro', { ...PRO_SALE, trialDays: 14 });
    const checkout = await context.create.execute(subscribe);
    expect(checkout.toState()).toMatchObject({ amount: 0, discountAmount: 0, trialDays: 14 });
    expect(context.world.trials.get('cs_1')).toBe(14);
    context.world.pay('cs_1', TRIAL);
    await context.event('cs_1');
    const {
      items: [subscription],
    } = await context.list.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      page: FIRST_PAGE,
    });
    return subscription!;
  }

  it('grants the trial as the first period, then starts the MRR with the first payment', async () => {
    const context = await setup();
    const subscription = await trialing(context);
    expect(subscription.toState()).toMatchObject({
      status: 'TRIALING',
      trialEndsAt: TRIAL.end,
      currentPeriodEnd: TRIAL.end,
    });
    // Rights and allocations from the start, like a paid period.
    expect(context.catalog.subscriptions.get(subscription.id)?.periods).toEqual([TRIAL]);
    expect(journal(context)).toEqual([['TRIAL_STARTED', 'EUR', 0, 0]]);

    current = PAID.start;
    context.world.renew('sub_cs_1', PAID);
    await context.subscriptionEvent('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    const [paid] = (
      await context.list.execute({ sessionToken: 'ada', organizationId: 'org_1', page: FIRST_PAGE })
    ).items;
    expect(paid!.toState()).toMatchObject({ status: 'ACTIVE', trialEndsAt: TRIAL.end });
    expect(context.catalog.subscriptions.get(subscription.id)?.periods).toEqual([TRIAL, PAID]);
    expect(journal(context)).toEqual([
      ['TRIAL_STARTED', 'EUR', 0, 0],
      ['TRIAL_CONVERTED', 'EUR', 0, 0],
      ['SUBSCRIPTION_STARTED', 'EUR', 0, 2900],
      ['SUBSCRIPTION_PAID', 'EUR', 2900, 0],
    ]);
  });

  it('a failed first payment goes through grace, and an unpaid trial ends without churn', async () => {
    const context = await setup();
    const subscription = await trialing(context);
    current = PAID.start;
    context.world.renew('sub_cs_1', PAID, false);
    context.world.failRenewal('sub_cs_1');
    await context.subscriptionEvent('sub_cs_1');
    const [late] = (
      await context.list.execute({ sessionToken: 'ada', organizationId: 'org_1', page: FIRST_PAGE })
    ).items;
    expect(late!.status).toBe('PAST_DUE');
    // Grace counts from the end of the trial.
    const [action] = [...context.store.actions.values()];
    expect(action!.executeAt).toEqual(day('2026-10-22'));
    current = day('2026-10-22');
    await context.grace.execute({ organizationId: 'org_1', actionId: action!.id });
    expect(context.catalog.subscriptions.get(subscription.id)?.ended).toBe(true);
    expect(journal(context)).toEqual([
      ['TRIAL_STARTED', 'EUR', 0, 0],
      ['TRIAL_ENDED', 'EUR', 0, 0],
    ]);
  });

  it('refuses a ONCE code with a trial: the free first invoice would take it', async () => {
    const context = await setup();
    context.catalog.sales.set('prc_pro', { ...PRO_SALE, trialDays: 14 });
    await offer(context, {}, { code: 'ONCE' });
    expect(await refusal(context, { priceId: 'prc_pro', promotionCode: 'ONCE' })).toBe(
      'TRIAL_CONFLICT',
    );
    // A FOREVER discount goes with it; nothing is charged at the checkout.
    await offer(context, { duration: 'FOREVER' }, { code: 'ALWAYS' });
    const checkout = await context.create.execute({ ...subscribe, promotionCode: 'ALWAYS' });
    expect(checkout.toState()).toMatchObject({
      amount: 0,
      discountAmount: 0,
      promotionCode: 'ALWAYS',
      trialDays: 14,
    });
  });

  it('starts paid when the application skips the trial (#481)', async () => {
    const context = await setup();
    context.catalog.sales.set('prc_pro', { ...PRO_SALE, trialDays: 14 });
    // A ONCE code applies, as without a trial.
    await offer(context, {}, { code: 'ONCE' });
    const checkout = await context.create.execute({
      ...subscribe,
      promotionCode: 'ONCE',
      skipTrial: true,
    });
    expect(checkout.toState()).toMatchObject({ trialDays: null, promotionCode: 'ONCE' });
    expect(checkout.toState().amount).toBeGreaterThan(0);
    expect(context.world.trials.get('cs_1')).toBeUndefined();
  });
});
