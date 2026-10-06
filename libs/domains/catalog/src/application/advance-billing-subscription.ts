import { SubscriptionNotFoundError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import type { Clock, CommerceStore } from './catalog.types.js';

// Billing confirmed the next paid period of a billing-managed subscription: the period
// advances and its allocations are granted, exactly once whatever the retries.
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
  }): Promise<{ advanced: boolean }> {
    const now = this.clock();
    return this.store.forOrganization(input.organizationId, async (commerce) => {
      const subscription = (await commerce.subscriptions()).find(
        (candidate) => candidate.reference === input.reference,
      );
      if (!subscription) {
        throw new SubscriptionNotFoundError();
      }
      const advanced = subscription.advanceTo(
        { start: input.periodStart, end: input.periodEnd },
        now,
      );
      if (advanced) {
        await this.engine.syncOne(commerce, this.engine.reader(commerce), subscription, now);
      }
      return { advanced };
    });
  }
}
