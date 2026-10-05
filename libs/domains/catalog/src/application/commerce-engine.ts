import { generateId } from '@pilo-platform/ids';
import {
  differentialAllocations,
  oneTimeAllocations,
  recurringAllocations,
} from '../domain/allocations.js';
import {
  CREDITS_UNIT,
  MONTHS_PER_YEAR,
  SUBSCRIPTION_ID_PREFIX,
  WEEKS_PER_YEAR,
} from '../domain/catalog.constants.js';
import type {
  AllocationDefinition,
  BillingCadence,
  PendingChange,
} from '../domain/catalog.types.js';
import { effectiveEntitlements } from '../domain/entitlements.js';
import type { OfferRevision } from '../domain/offer-revision.js';
import type { Price } from '../domain/price.js';
import type { Purchase } from '../domain/purchase.js';
import { Subscription } from '../domain/subscription.js';
import { CatalogReader } from './catalog-reader.js';
import { INSTANT_MS } from './catalog.constants.js';
import type {
  CatalogSettingsRepository,
  OfferRepository,
  OfferRevisionRepository,
  OrganizationCatalogView,
  OrganizationCommerce,
  PriceRepository,
  PurchaseView,
  SubscriptionView,
} from './catalog.types.js';

function cadenceOf(price: Price): BillingCadence {
  if (price.interval === null) {
    throw new Error(`Price ${price.id} is not recurring`);
  }
  return { interval: price.interval, intervalCount: price.intervalCount };
}

// Credits granted per month by a revision (upgrade or downgrade).
function monthlyCredits(definitions: AllocationDefinition[]): number {
  const perMonth = {
    once: 0,
    week: WEEKS_PER_YEAR / MONTHS_PER_YEAR,
    month: 1,
    year: 1 / MONTHS_PER_YEAR,
  };
  return definitions
    .filter((definition) => definition.unit === CREDITS_UNIT)
    .reduce((sum, definition) => sum + definition.amount * perMonth[definition.cadence], 0);
}

function monthlyAmount(price: Price): number {
  const { amount, interval, intervalCount } = price.toState();
  const months = (interval === 'year' ? MONTHS_PER_YEAR : 1) * intervalCount;
  return interval === null ? 0 : amount / months;
}

// The shared rules of the catalog's commercial life: lazy renewal, default plan, effective
// entitlements, plan changes applied now with an allocation differential.
export class CommerceEngine {
  constructor(
    private readonly offers: OfferRepository,
    private readonly revisions: OfferRevisionRepository,
    private readonly prices: PriceRepository,
    private readonly settings: CatalogSettingsRepository,
  ) {}

  reader(): CatalogReader {
    return new CatalogReader(this.offers, this.revisions, this.prices);
  }

  // Brings every live subscription of the organization up to `now`: periods, scheduled
  // changes, ends, recurring allocations. Idempotent.
  async sync(commerce: OrganizationCommerce, reader: CatalogReader, now: Date): Promise<void> {
    // Sequential: every step writes in the same transaction.
    // oxlint-disable no-await-in-loop
    for (const subscription of await commerce.subscriptions()) {
      if (subscription.isLive) {
        await this.syncSubscription(commerce, reader, subscription, now);
      }
    }
  }

  private async syncSubscription(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    subscription: Subscription,
    now: Date,
  ): Promise<void> {
    const cadences = new Map<string, BillingCadence>();
    // Sequential: each period depends on the previous one, in the same transaction.
    // oxlint-disable no-await-in-loop
    for (const priceId of [subscription.priceId, subscription.pendingChange?.priceId]) {
      if (priceId) {
        cadences.set(priceId, cadenceOf(await reader.price(priceId)));
      }
    }
    for (;;) {
      const boundaryAt = subscription.currentPeriodEnd;
      const to = new Date(Math.min(now.getTime(), boundaryAt.getTime() - INSTANT_MS));
      if (to >= subscription.allocatedUntil) {
        const revision = await reader.revision(subscription.revisionId);
        await commerce.grant(
          { organizationId: subscription.organizationId, subscriptionId: subscription.id },
          recurringAllocations({
            ownerId: subscription.id,
            definitions: revision.allocations,
            quantity: subscription.quantity,
            anchor: subscription.startedAt,
            from: subscription.allocatedUntil,
            to,
            reason: 'renewal',
          }),
          now,
        );
        subscription.markAllocatedUntil(new Date(to.getTime() + INSTANT_MS));
      }
      if (boundaryAt > now || !subscription.advance((priceId) => cadences.get(priceId)!)) {
        break;
      }
    }
    await commerce.saveSubscription(subscription);
  }

  // Starts a subscription with its one-time allocations and its first recurring ones.
  async start(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    input: {
      organizationId: string;
      revision: OfferRevision;
      price: Price;
      quantity: number;
      now: Date;
    },
  ): Promise<{ subscription: Subscription; result: 'saved' | 'plan_exists' }> {
    const offer = await reader.offer(input.revision.offerId);
    const subscription = Subscription.start({
      id: generateId(SUBSCRIPTION_ID_PREFIX),
      organizationId: input.organizationId,
      offerId: offer.id,
      offerKind: offer.kind,
      revisionId: input.revision.id,
      priceId: input.price.id,
      cadence: cadenceOf(input.price),
      quantity: input.quantity,
      now: input.now,
    });
    const result = await commerce.insertSubscription(subscription);
    if (result === 'saved') {
      await commerce.grant(
        { organizationId: input.organizationId, subscriptionId: subscription.id },
        oneTimeAllocations({
          ownerId: subscription.id,
          definitions: input.revision.allocations,
          quantity: input.quantity,
          at: input.now,
          reason: 'start',
        }),
        input.now,
      );
      await this.syncSubscription(commerce, reader, subscription, input.now);
    }
    return { subscription, result };
  }

  // Gives the instance's default plan to an organization without a live plan.
  async ensureDefaultPlan(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    organizationId: string,
    now: Date,
  ) {
    const subscriptions = await commerce.subscriptions();
    if (
      subscriptions.some((subscription) => subscription.isLive && subscription.offerKind === 'plan')
    ) {
      return;
    }
    const defaultPlan = (await this.settings.get()).defaultPlan;
    if (!defaultPlan) {
      return;
    }
    const offer = await reader.offer(defaultPlan.offerId);
    const revision = await this.revisions.findByNumber(offer.id, offer.currentRevision);
    if (!revision) {
      return;
    }
    await this.start(commerce, reader, {
      organizationId,
      revision,
      price: await reader.price(defaultPlan.priceId),
      quantity: 1,
      now,
    });
  }

  async isUpgrade(
    reader: CatalogReader,
    current: { revisionId: string; priceId: string; quantity: number },
    next: { revision: OfferRevision; price: Price; quantity: number },
  ): Promise<boolean> {
    const currentRevision = await reader.revision(current.revisionId);
    const currentPrice = await reader.price(current.priceId);
    const currentCredits = monthlyCredits(currentRevision.allocations) * current.quantity;
    const nextCredits = monthlyCredits(next.revision.allocations) * next.quantity;
    if (currentCredits !== nextCredits) {
      return nextCredits > currentCredits;
    }
    return (
      monthlyAmount(next.price) * next.quantity >= monthlyAmount(currentPrice) * current.quantity
    );
  }

  // Applies a change now: the allocation period stays, only the differential is granted.
  async changeNow(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    subscription: Subscription,
    change: Omit<PendingChange, 'effectiveAt'>,
    now: Date,
  ): Promise<void> {
    const revision = await reader.revision(change.revisionId);
    await commerce.grant(
      { organizationId: subscription.organizationId, subscriptionId: subscription.id },
      differentialAllocations({
        definitions: revision.allocations,
        quantity: change.quantity,
        anchor: subscription.startedAt,
        now,
        granted: await commerce.allocations({ subscriptionId: subscription.id }),
      }),
      now,
    );
    subscription.changeNow(
      change,
      {
        previous: cadenceOf(await reader.price(subscription.priceId)),
        next: cadenceOf(await reader.price(change.priceId)),
      },
      now,
    );
    await commerce.saveSubscription(subscription);
  }

  // Moves a purchase to another revision now, granting its one-time differential.
  async movePurchase(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    purchase: Purchase,
    revisionId: string,
    now: Date,
  ): Promise<void> {
    const revision = await reader.revision(revisionId);
    await commerce.grant(
      { organizationId: purchase.organizationId, purchaseId: purchase.id },
      differentialAllocations({
        definitions: revision.allocations.filter((definition) => definition.cadence === 'once'),
        quantity: purchase.quantity,
        anchor: purchase.purchasedAt,
        now,
        granted: await commerce.allocations({ purchaseId: purchase.id }),
      }),
      now,
    );
    purchase.moveToRevision(revisionId, now);
    await commerce.savePurchase(purchase);
  }

  async subscriptionView(
    reader: CatalogReader,
    subscription: Subscription,
  ): Promise<SubscriptionView> {
    const pending = subscription.pendingChange;
    return {
      subscription,
      offer: await reader.offer(subscription.offerId),
      revision: await reader.revision(subscription.revisionId),
      price: await reader.price(subscription.priceId),
      pendingChange: pending
        ? {
            offer: await reader.offer(pending.offerId),
            revision: await reader.revision(pending.revisionId),
            price: await reader.price(pending.priceId),
          }
        : null,
    };
  }

  async purchaseView(reader: CatalogReader, purchase: Purchase): Promise<PurchaseView> {
    return {
      purchase,
      offer: await reader.offer(purchase.offerId),
      revision: await reader.revision(purchase.revisionId),
      price: await reader.price(purchase.priceId),
    };
  }

  // The organization's commercial state now, after renewal and default plan.
  async describe(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    organizationId: string,
    now: Date,
  ): Promise<OrganizationCatalogView> {
    await this.sync(commerce, reader, now);
    await this.ensureDefaultPlan(commerce, reader, organizationId, now);
    const subscriptions = await Promise.all(
      (await commerce.subscriptions())
        .filter((subscription) => subscription.isLive)
        .map((subscription) => this.subscriptionView(reader, subscription)),
    );
    const purchases = await Promise.all(
      (await commerce.purchases()).map((purchase) => this.purchaseView(reader, purchase)),
    );
    const grants = [
      ...subscriptions.flatMap((view) =>
        view.revision.entitlements.map((grant) => ({
          grant,
          quantity: view.subscription.quantity,
        })),
      ),
      ...purchases
        .filter((view) => view.purchase.isActive)
        .flatMap((view) =>
          view.revision.entitlements.map((grant) => ({ grant, quantity: view.purchase.quantity })),
        ),
    ];
    const allocations = (await commerce.allAllocations()).filter(
      (allocation) =>
        allocation.periodStart <= now &&
        (allocation.periodEnd === null || allocation.periodEnd > now) &&
        (allocation.expiresAt === null || allocation.expiresAt > now),
    );
    return {
      entitlements: effectiveEntitlements(grants),
      plan: subscriptions.find((view) => view.offer.kind === 'plan') ?? null,
      subscriptions,
      purchases,
      allocations,
    };
  }
}
