import type { CommerceEngine } from './commerce-engine.js';
import type { BillingChange, Clock, CommerceStore } from './catalog.types.js';

// Whether a billing-managed subscription may move to this price and quantity, and how: same
// product, or another product of its SINGLE group, sellable, different from the current plan;
// upgrade or downgrade and the catalog's timing for it. Billing asks before any provider call.
export class PrepareBillingChange {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: {
    organizationId: string;
    reference: string;
    priceId: string;
    quantity?: number;
  }): Promise<BillingChange> {
    const now = this.clock();
    return this.store.forOrganization(input.organizationId, async (commerce) => {
      const reader = this.engine.reader(commerce);
      await this.engine.sync(commerce, reader, now);
      const subscription = (await commerce.subscriptions()).find(
        (candidate) =>
          candidate.reference === input.reference && candidate.isLive && candidate.isBillingManaged,
      );
      if (!subscription) {
        return { allowed: false, reason: 'SUBSCRIPTION_NOT_FOUND' };
      }
      const { lookups } = commerce;
      const price = await lookups.prices.findById(input.priceId);
      if (!price) {
        return { allowed: false, reason: 'PRICE_NOT_FOUND' };
      }
      const product = await lookups.products.findById(price.productId);
      const revision = product
        ? await lookups.revisions.findByNumber(product.id, product.currentRevision)
        : null;
      if (!product?.active || !price.active || price.type !== 'recurring' || !revision) {
        return { allowed: false, reason: 'NOT_SELLABLE' };
      }
      if (product.id !== subscription.productId) {
        const current = await reader.product(subscription.productId);
        const group = current.groupId ? await reader.group(current.groupId) : null;
        if (!group?.isExclusive || product.groupId !== group.id) {
          return { allowed: false, reason: 'NOT_SAME_GROUP' };
        }
        // A private product is reached through a checkout link or the admin, never a change.
        if (product.isPrivate) {
          return { allowed: false, reason: 'PRIVATE' };
        }
      }
      const quantity = input.quantity ?? subscription.quantity;
      if (price.id === subscription.priceId && quantity === subscription.quantity) {
        return { allowed: false, reason: 'NO_CHANGE' };
      }
      const isUpgrade = await this.engine.isUpgrade(reader, subscription, {
        revision,
        price,
        quantity,
      });
      return {
        allowed: true,
        productName: product.name,
        revisionId: revision.id,
        priceId: price.id,
        quantity,
        isUpgrade,
        timing: (await lookups.settings.get()).timingFor(isUpgrade),
      };
    });
  }
}
