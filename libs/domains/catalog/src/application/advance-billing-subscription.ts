import { SubscriptionNotFoundError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import { resolveBillingPlan } from './billing-plan.js';
import type { BillingPlan, Clock, CommerceStore } from './catalog.types.js';

// Billing confirmed the next paid period of a billing-managed subscription: the period
// advances and its allocations are granted, exactly once whatever the retries. A plan changed
// at the renewal (NEXT_PERIOD) applies from the new period, without differential.
export class AdvanceBillingSubscription {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: {
    organizationId: string;
    reference: string;
    periodStart: Date;
    periodEnd: Date;
    plan?: BillingPlan;
  }): Promise<{ advanced: boolean }> {
    const now = this.clock();
    return this.store.forOrganization(input.organizationId, async (commerce) => {
      const subscription = (await commerce.subscriptions()).find(
        (candidate) => candidate.reference === input.reference,
      );
      if (!subscription) {
        throw new SubscriptionNotFoundError();
      }
      const reader = this.engine.reader(commerce);
      const change = input.plan ? await resolveBillingPlan(commerce.lookups, input.plan) : null;
      // The ending period's allocations follow the plan it was paid for.
      await this.engine.syncOne(commerce, reader, subscription, now);
      const advanced = subscription.advanceTo(
        { start: input.periodStart, end: input.periodEnd },
        now,
      );
      if (advanced) {
        if (change && !subscription.isOnPlan(change)) {
          subscription.switchBillingPlan(change, now);
        }
        await this.engine.syncOne(commerce, reader, subscription, now);
      }
      return { advanced };
    });
  }
}
