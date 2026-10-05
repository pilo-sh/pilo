import { describe, expect, it } from 'vitest';
import {
  AccessPendingError,
  CatalogInvalidError,
  OfferInUseError,
  PermissionDeniedError,
  PlanAlreadyActiveError,
} from '../domain/errors.js';
import { AddPrice } from './add-price.js';
import { CancelSubscription } from './cancel-subscription.js';
import { ChangeSubscription } from './change-subscription.js';
import { CommerceEngine } from './commerce-engine.js';
import { CreateOffer } from './create-offer.js';
import { DeleteOffer } from './delete-offer.js';
import { DescribeOrganizationCommerce } from './describe-organization-commerce.js';
import { GetMyOrganizationCommerce } from './get-my-organization-commerce.js';
import { MigrateRevision } from './migrate-revision.js';
import { PublishRevision } from './publish-revision.js';
import { PurchaseOffer } from './purchase-offer.js';
import { RefundPurchase } from './refund-purchase.js';
import { Subscribe } from './subscribe.js';
import {
  InMemoryCatalogSettings,
  InMemoryCommerce,
  InMemoryOffers,
  InMemoryOrganizations,
  InMemoryPrices,
  InMemoryRevisions,
} from './testing.js';
import { UpdateCatalogSettings } from './update-catalog-settings.js';

const DAY = 86_400_000;
const monthlyCredits = (amount: number) => ({
  unit: 'credits',
  amount,
  cadence: 'month' as const,
  expiration: 'end_of_period' as const,
  expirationDays: null,
});

function setup() {
  let now = new Date('2026-01-12T00:00:00Z');
  const clock = () => now;
  const revisions = new InMemoryRevisions();
  const offers = new InMemoryOffers(revisions);
  revisions.offers = offers;
  const prices = new InMemoryPrices();
  const settings = new InMemoryCatalogSettings();
  const store = new InMemoryCommerce();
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
  const engine = new CommerceEngine(offers, revisions, prices, settings);
  const deps = { offers, revisions, prices, store, engine, organizations, settings, clock };
  const describeCommerce = new DescribeOrganizationCommerce(store, engine, organizations, clock);
  return {
    offers,
    store,
    settings,
    travel: (days: number) => {
      now = new Date(now.getTime() + days * DAY);
    },
    createOffer: new CreateOffer(offers, revisions, clock),
    publish: new PublishRevision(offers, revisions, clock),
    addPrice: new AddPrice(offers, prices, clock),
    deleteOffer: new DeleteOffer(offers),
    updateSettings: new UpdateCatalogSettings(settings, offers, prices, clock),
    subscribe: new Subscribe(deps),
    change: new ChangeSubscription(deps),
    cancel: new CancelSubscription(store, engine, clock),
    purchase: new PurchaseOffer(deps),
    refund: new RefundPurchase(store, engine, clock),
    migrate: new MigrateRevision(offers, revisions, store, engine, clock),
    describe: describeCommerce,
    mine: new GetMyOrganizationCommerce(organizations, organizations, describeCommerce),
  };
}

// The PRO plan of docs/CATALOG.md → Étape A.
async function pro(context: ReturnType<typeof setup>) {
  await context.createOffer.execute({
    key: 'PRO',
    kind: 'plan',
    name: 'Pro',
    entitlements: [
      { key: 'projects.max', type: 'limit', mode: 'SET', value: 20 },
      { key: 'members.max', type: 'limit', mode: 'SET', value: 5 },
      { key: 'custom_domain', type: 'boolean', mode: 'SET', value: true },
    ],
    allocations: [monthlyCredits(10_000)],
  });
  const monthly = await context.addPrice.execute({
    offerKey: 'PRO',
    type: 'recurring',
    amount: 2900,
    currency: 'EUR',
    interval: 'month',
  });
  const yearly = await context.addPrice.execute({
    offerKey: 'PRO',
    type: 'recurring',
    amount: 29000,
    currency: 'EUR',
    interval: 'year',
  });
  return { monthly, yearly };
}

async function team(context: ReturnType<typeof setup>) {
  await context.createOffer.execute({
    key: 'TEAM',
    kind: 'plan',
    name: 'Team',
    entitlements: [],
    allocations: [monthlyCredits(25_000)],
  });
  return context.addPrice.execute({
    offerKey: 'TEAM',
    type: 'recurring',
    amount: 9900,
    currency: 'EUR',
    interval: 'month',
  });
}

const credits = (view: { allocations: { unit: string; amount: number }[] }) =>
  view.allocations
    .filter((allocation) => allocation.unit === 'credits')
    .reduce((sum, allocation) => sum + allocation.amount, 0);

describe('step A scenarios', () => {
  it('1. subscribes an organization to PRO without payment', async () => {
    const context = setup();
    const { monthly } = await pro(context);
    const subscribed = await context.subscribe.execute({
      organizationId: 'org_x',
      offerKey: 'PRO',
      priceId: monthly.id,
    });
    expect(subscribed.subscription.toState()).toMatchObject({ status: 'active', quantity: 1 });
    const view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.entitlements).toEqual({
      'projects.max': 20,
      'members.max': 5,
      custom_domain: true,
    });
    expect(view.plan?.offer.key).toBe('PRO');
    expect(view.allocations).toEqual([
      expect.objectContaining({
        unit: 'credits',
        amount: 10_000,
        reason: 'start',
        expiresAt: new Date('2026-02-12T00:00:00Z'),
      }),
    ]);
    await expect(
      context.subscribe.execute({ organizationId: 'org_x', offerKey: 'PRO', priceId: monthly.id }),
    ).rejects.toThrow(PlanAlreadyActiveError);
  });

  it('2. sells a lifetime offer once, without a subscription', async () => {
    const context = setup();
    await context.createOffer.execute({
      key: 'LIFETIME',
      kind: 'plan',
      name: 'Lifetime',
      entitlements: [{ key: 'app_access', type: 'boolean', mode: 'SET', value: true }],
      allocations: [],
    });
    const once = await context.addPrice.execute({
      offerKey: 'LIFETIME',
      type: 'one_time',
      amount: 19900,
      currency: 'EUR',
    });
    await expect(
      context.subscribe.execute({
        organizationId: 'org_y',
        offerKey: 'LIFETIME',
        priceId: once.id,
      }),
    ).rejects.toThrow(CatalogInvalidError);
    const bought = await context.purchase.execute({
      organizationId: 'org_y',
      offerKey: 'LIFETIME',
      priceId: once.id,
    });
    const view = await context.describe.execute({ organizationId: 'org_y' });
    expect(view.entitlements).toEqual({ app_access: true });
    expect(view.subscriptions).toEqual([]);
    await context.refund.execute({ purchaseId: bought.purchase.id });
    expect((await context.describe.execute({ organizationId: 'org_y' })).entitlements).toEqual({});
  });

  it('3. adds seats with an add-on, without changing plan', async () => {
    const context = setup();
    const { monthly } = await pro(context);
    await context.subscribe.execute({
      organizationId: 'org_x',
      offerKey: 'PRO',
      priceId: monthly.id,
    });
    await context.createOffer.execute({
      key: 'SEATS',
      kind: 'add_on',
      name: 'Extra seats',
      entitlements: [{ key: 'members.max', type: 'limit', mode: 'INCREMENT', value: 5 }],
      allocations: [],
    });
    const seats = await context.addPrice.execute({
      offerKey: 'SEATS',
      type: 'recurring',
      amount: 1000,
      currency: 'EUR',
      interval: 'month',
    });
    await context.subscribe.execute({
      organizationId: 'org_x',
      offerKey: 'SEATS',
      priceId: seats.id,
      quantity: 2,
    });
    const view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.entitlements['members.max']).toBe(15);
    expect(view.plan?.offer.key).toBe('PRO');
  });

  it('4. keeps existing customers on their revision until an explicit migration', async () => {
    const context = setup();
    const { monthly } = await pro(context);
    await context.subscribe.execute({
      organizationId: 'org_x',
      offerKey: 'PRO',
      priceId: monthly.id,
    });
    await context.publish.execute({
      offerKey: 'PRO',
      entitlements: [{ key: 'projects.max', type: 'limit', mode: 'SET', value: 50 }],
      allocations: [monthlyCredits(20_000)],
    });
    expect(
      (await context.describe.execute({ organizationId: 'org_x' })).plan?.revision.number,
    ).toBe(1);
    const migrated = await context.migrate.execute({
      offerKey: 'PRO',
      toRevision: 2,
      fromRevisions: [1],
      effective: 'NEXT_PERIOD',
    });
    expect(migrated).toEqual({ subscriptions: 1, purchases: 0 });
    let view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.plan).toMatchObject({
      revision: expect.objectContaining({ number: 1 }),
      pendingChange: expect.objectContaining({ revision: expect.objectContaining({ number: 2 }) }),
    });
    context.travel(31);
    view = await context.describe.execute({ organizationId: 'org_x' });
    expect(view.plan?.revision.number).toBe(2);
    expect(view.entitlements['projects.max']).toBe(50);
    expect(credits(view)).toBe(20_000);
  });
});

describe('plan transitions', () => {
  it('upgrades now with the differential and downgrades at the end of the period', async () => {
    const context = setup();
    const { monthly } = await pro(context);
    const teamPrice = await team(context);
    const { subscription } = await context.subscribe.execute({
      organizationId: 'org_x',
      offerKey: 'PRO',
      priceId: monthly.id,
    });
    context.travel(5);
    const upgraded = await context.change.execute({
      subscriptionId: subscription.id,
      offerKey: 'TEAM',
      priceId: teamPrice.id,
    });
    expect(upgraded.offer.key).toBe('TEAM');
    expect(credits(await context.describe.execute({ organizationId: 'org_x' }))).toBe(25_000);

    // Going back down is scheduled; going up again grants nothing more this period.
    const downgraded = await context.change.execute({
      subscriptionId: subscription.id,
      offerKey: 'PRO',
      priceId: monthly.id,
    });
    expect(downgraded.offer.key).toBe('TEAM');
    expect(downgraded.pendingChange?.offer.key).toBe('PRO');
    await context.change.execute({
      subscriptionId: subscription.id,
      offerKey: 'PRO',
      priceId: monthly.id,
      effective: 'IMMEDIATE',
    });
    await context.change.execute({
      subscriptionId: subscription.id,
      offerKey: 'TEAM',
      priceId: teamPrice.id,
    });
    expect(credits(await context.describe.execute({ organizationId: 'org_x' }))).toBe(25_000);
  });

  it('switches to the yearly price, keeping monthly credits', async () => {
    const context = setup();
    const { monthly, yearly } = await pro(context);
    const { subscription } = await context.subscribe.execute({
      organizationId: 'org_x',
      offerKey: 'PRO',
      priceId: monthly.id,
    });
    const changed = await context.change.execute({
      subscriptionId: subscription.id,
      priceId: yearly.id,
      effective: 'IMMEDIATE',
    });
    expect(changed.subscription.currentPeriodEnd).toEqual(new Date('2027-01-12T00:00:00Z'));
    context.travel(31);
    expect(credits(await context.describe.execute({ organizationId: 'org_x' }))).toBe(10_000);
    expect(
      (await context.describe.execute({ organizationId: 'org_x' })).allocations[0]?.periodStart,
    ).toEqual(new Date('2026-02-12T00:00:00Z'));
  });

  it('gives the default plan and falls back to it when a plan ends', async () => {
    const context = setup();
    const { monthly } = await pro(context);
    await context.createOffer.execute({
      key: 'FREE',
      kind: 'plan',
      name: 'Free',
      entitlements: [],
      allocations: [monthlyCredits(500)],
    });
    const free = await context.addPrice.execute({
      offerKey: 'FREE',
      type: 'recurring',
      amount: 0,
      currency: 'EUR',
      interval: 'month',
    });
    await context.updateSettings.execute({ defaultPlan: { offerKey: 'FREE', priceId: free.id } });
    expect((await context.describe.execute({ organizationId: 'org_y' })).plan?.offer.key).toBe(
      'FREE',
    );
    const { subscription } = await context.subscribe.execute({
      organizationId: 'org_x',
      offerKey: 'PRO',
      priceId: monthly.id,
    });
    await context.cancel.execute({ subscriptionId: subscription.id, effective: 'END_OF_PERIOD' });
    expect((await context.describe.execute({ organizationId: 'org_x' })).plan?.offer.key).toBe(
      'PRO',
    );
    context.travel(31);
    expect((await context.describe.execute({ organizationId: 'org_x' })).plan?.offer.key).toBe(
      'FREE',
    );
  });
});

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

  it('refuses to delete a sold offer', async () => {
    const context = setup();
    await pro(context);
    context.offers.sold.add([...context.offers.rows.values()][0]!.id);
    await expect(context.deleteOffer.execute({ offerKey: 'PRO' })).rejects.toThrow(OfferInUseError);
  });
});
