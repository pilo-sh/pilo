import { generateId } from '@pilo/ids';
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
import type { ProductRevision } from '../domain/product-revision.js';
import type { Price } from '../domain/price.js';
import type { Purchase } from '../domain/purchase.js';
import { Subscription } from '../domain/subscription.js';
import { CatalogReader } from './catalog-reader.js';
import { INSTANT_MS } from './catalog.constants.js';
import type {
  OrganizationCatalogView,
  OrganizationCommerce,
  PrimaryProduct,
  PurchaseView,
  SubscriptionView,
} from './catalog.types.js';
import { GroupAlreadyActiveError } from '../domain/errors.js';
import type { Product } from '../domain/product.js';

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

// The shared rules of the catalog's commercial life: lazy renewal, group exclusivity, default
// products, effective entitlements, changes applied now with an allocation differential.
export class CommerceEngine {
  // Reads through the organization's transaction (CatalogLookups).
  reader(commerce: OrganizationCommerce): CatalogReader {
    return new CatalogReader(commerce.lookups);
  }

  // Products effectively active for the organization: live subscriptions and active purchases.
  private async activeProducts(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    ignoreSubscriptionId?: string,
  ): Promise<Product[]> {
    const subscriptions = (await commerce.subscriptions()).filter(
      (subscription) => subscription.isLive && subscription.id !== ignoreSubscriptionId,
    );
    const purchases = (await commerce.purchases()).filter((purchase) => purchase.isActive);
    return Promise.all(
      [
        ...subscriptions.map((item) => item.productId),
        ...purchases.map((item) => item.productId),
      ].map((id) => reader.product(id)),
    );
  }

  // A SINGLE group allows one effectively active product per organization, whatever its origin
  // (subscription or purchase). Purchase history is never touched.
  async assertGroupAvailable(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    product: Product,
    ignoreSubscriptionId?: string,
  ): Promise<void> {
    if (product.groupId === null) {
      return;
    }
    const group = await reader.group(product.groupId);
    if (!group.isExclusive) {
      return;
    }
    const active = await this.activeProducts(commerce, reader, ignoreSubscriptionId);
    if (active.some((candidate) => candidate.groupId === group.id)) {
      throw new GroupAlreadyActiveError(group.key);
    }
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

  // Grants what is due for one subscription now (billing use cases call it after a change).
  async syncOne(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    subscription: Subscription,
    now: Date,
  ): Promise<void> {
    await this.syncSubscription(commerce, reader, subscription, now);
  }

  // The live autonomous subscription to the default product of a product's SINGLE group, which a
  // paid subscription replaces.
  async replaceableDefault(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    product: Product,
  ): Promise<Subscription | null> {
    if (product.groupId === null) {
      return null;
    }
    const group = await reader.group(product.groupId);
    const fallback = group.defaultProduct;
    if (!group.isExclusive || !fallback) {
      return null;
    }
    return (
      (await commerce.subscriptions()).find(
        (subscription) =>
          subscription.isLive &&
          !subscription.isBillingManaged &&
          subscription.productId === fallback.productId,
      ) ?? null
    );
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
      // A billing-managed subscription receives the allocations of its paid period as time
      // passes, but only billing moves it to the next period.
      if (
        subscription.isBillingManaged ||
        boundaryAt > now ||
        !subscription.advance((priceId) => cadences.get(priceId)!)
      ) {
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
      revision: ProductRevision;
      price: Price;
      quantity: number;
      now: Date;
    },
  ): Promise<Subscription> {
    const product = await reader.product(input.revision.productId);
    await this.assertGroupAvailable(commerce, reader, product);
    const subscription = Subscription.start({
      id: generateId(SUBSCRIPTION_ID_PREFIX),
      organizationId: input.organizationId,
      productId: product.id,
      revisionId: input.revision.id,
      priceId: input.price.id,
      cadence: cadenceOf(input.price),
      quantity: input.quantity,
      now: input.now,
    });
    await commerce.insertSubscription(subscription);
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
    return subscription;
  }

  // Gives each SINGLE group's default product to an organization with nothing active in it.
  async ensureDefaultProducts(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    organizationId: string,
    now: Date,
  ) {
    const groups = (await commerce.lookups.groups.list()).filter(
      (group) => group.defaultProduct !== null,
    );
    if (groups.length === 0) {
      return;
    }
    const active = await this.activeProducts(commerce, reader);
    // Sequential: each default subscription changes what is active, in the same transaction.
    // oxlint-disable no-await-in-loop
    for (const group of groups) {
      const fallback = group.defaultProduct!;
      if (active.some((product) => product.groupId === group.id)) {
        continue;
      }
      const product = await reader.product(fallback.productId);
      const revision = await commerce.lookups.revisions.findByNumber(
        product.id,
        product.currentRevision,
      );
      const price = await reader.price(fallback.priceId);
      if (
        !revision ||
        !price.active ||
        price.type !== 'recurring' ||
        product.groupId !== group.id
      ) {
        continue;
      }
      await this.start(commerce, reader, { organizationId, revision, price, quantity: 1, now });
      active.push(product);
    }
  }

  async isUpgrade(
    reader: CatalogReader,
    current: { revisionId: string; priceId: string; quantity: number },
    next: { revision: ProductRevision; price: Price; quantity: number },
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
      product: await reader.product(subscription.productId),
      revision: await reader.revision(subscription.revisionId),
      price: await reader.priceView(subscription.priceId),
      pendingChange: pending
        ? {
            product: await reader.product(pending.productId),
            revision: await reader.revision(pending.revisionId),
            price: await reader.priceView(pending.priceId),
          }
        : null,
    };
  }

  // When a live subscription renews next, as its lazy renewal would see it now (read only).
  async nextRenewal(reader: CatalogReader, subscription: Subscription, now: Date): Promise<Date> {
    const projected = Subscription.restore(subscription.toState());
    if (projected.isBillingManaged) {
      return projected.currentPeriodEnd;
    }
    const cadences = new Map<string, BillingCadence>();
    // oxlint-disable no-await-in-loop
    while (projected.currentPeriodEnd <= now) {
      for (const priceId of [projected.priceId, projected.pendingChange?.priceId]) {
        if (priceId && !cadences.has(priceId)) {
          cadences.set(priceId, cadenceOf(await reader.price(priceId)));
        }
      }
      if (!projected.advance((priceId) => cadences.get(priceId)!)) {
        break;
      }
    }
    // oxlint-enable no-await-in-loop
    return projected.currentPeriodEnd;
  }

  async purchaseView(reader: CatalogReader, purchase: Purchase): Promise<PurchaseView> {
    return {
      purchase,
      product: await reader.product(purchase.productId),
      revision: await reader.revision(purchase.revisionId),
      price: await reader.priceView(purchase.priceId),
    };
  }

  private async primaryProduct(
    commerce: OrganizationCommerce,
    subscriptions: SubscriptionView[],
    purchases: PurchaseView[],
  ): Promise<PrimaryProduct | null> {
    const primaryGroupId = (await commerce.lookups.settings.get()).primaryGroupId;
    if (primaryGroupId === null) {
      return null;
    }
    const subscription = subscriptions.find((view) => view.product.groupId === primaryGroupId);
    if (subscription) {
      return {
        product: subscription.product,
        revision: subscription.revision,
        origin: 'subscription',
      };
    }
    const purchase = purchases.find(
      (view) => view.purchase.isActive && view.product.groupId === primaryGroupId,
    );
    return purchase
      ? { product: purchase.product, revision: purchase.revision, origin: 'purchase' }
      : null;
  }

  // The organization's commercial state now, after renewal and default products.
  // What every read of an organization's commerce starts with: due renewals applied, default
  // products granted.
  async bringUpToDate(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    organizationId: string,
    now: Date,
  ): Promise<void> {
    await this.sync(commerce, reader, now);
    await this.ensureDefaultProducts(commerce, reader, organizationId, now);
  }

  async describe(
    commerce: OrganizationCommerce,
    reader: CatalogReader,
    organizationId: string,
    now: Date,
  ): Promise<OrganizationCatalogView> {
    await this.bringUpToDate(commerce, reader, organizationId, now);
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
      primaryProduct: await this.primaryProduct(commerce, subscriptions, purchases),
      subscriptions,
      purchases,
      allocations,
    };
  }
}
