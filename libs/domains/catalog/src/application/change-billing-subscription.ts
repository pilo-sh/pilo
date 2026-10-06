import { SubscriptionNotFoundError } from '../domain/errors.js';
import { resolveBillingPlan } from './billing-plan.js';
import type { CommerceEngine } from './commerce-engine.js';
import type { BillingPlan, Clock, CommerceStore } from './catalog.types.js';

// The provider confirmed a change within the paid period: the plan changes now and only the
// allocation differential is granted, once whatever the retries.
export class ChangeBillingSubscription {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: {
    organizationId: string;
    reference: string;
    plan: BillingPlan;
  }): Promise<{ changed: boolean }> {
    const now = this.clock();
    return this.store.forOrganization(input.organizationId, async (commerce) => {
      const reader = this.engine.reader(commerce);
      const subscription = (await commerce.subscriptions()).find(
        (candidate) => candidate.reference === input.reference && candidate.isLive,
      );
      if (!subscription) {
        throw new SubscriptionNotFoundError();
      }
      const change = await resolveBillingPlan(commerce.lookups, input.plan);
      if (subscription.isOnPlan(change)) {
        return { changed: false };
      }
      // The current plan's allocations up to now first, then the differential.
      await this.engine.syncOne(commerce, reader, subscription, now);
      await this.engine.changeNow(commerce, reader, subscription, change, now);
      return { changed: true };
    });
  }
}
