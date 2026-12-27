import { SubscriptionBillingManagedError, SubscriptionNotFoundError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import type {
  CancelSubscriptionInput,
  Clock,
  CommerceStore,
  SubscriptionView,
} from './catalog.types.js';

// Admin: ends a subscription now or at the end of its period; a paid one ends through billing. Allocations already granted
// keep their expiry.
export class CancelSubscription {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CancelSubscriptionInput): Promise<SubscriptionView> {
    const organizationId = await this.store.organizationOfSubscription(input.subscriptionId);
    if (!organizationId) {
      throw new SubscriptionNotFoundError();
    }
    const now = this.clock();
    return this.store.forOrganization(organizationId, async (commerce) => {
      const reader = this.engine.reader(commerce);
      await this.engine.sync(commerce, reader, now);
      const subscription = (await commerce.subscriptions()).find(
        (candidate) => candidate.id === input.subscriptionId,
      );
      if (!subscription) {
        throw new SubscriptionNotFoundError();
      }
      if (subscription.isBillingManaged) {
        throw new SubscriptionBillingManagedError();
      }
      subscription.cancel(input.effective, now, {
        reason: input.reason ?? null,
        comment: input.comment ?? null,
      });
      await commerce.saveSubscription(subscription);
      return this.engine.subscriptionView(reader, subscription);
    });
  }
}

// Admin: resumes a subscription set to end at the end of its period (#520). A paid one is
// resumed through billing, like its cancellation.
export class ResumeSubscription {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { subscriptionId: string }): Promise<SubscriptionView> {
    const organizationId = await this.store.organizationOfSubscription(input.subscriptionId);
    if (!organizationId) {
      throw new SubscriptionNotFoundError();
    }
    const now = this.clock();
    return this.store.forOrganization(organizationId, async (commerce) => {
      const reader = this.engine.reader(commerce);
      // An end already reached is applied first: an ended subscription is not resumed.
      await this.engine.sync(commerce, reader, now);
      const subscription = (await commerce.subscriptions()).find(
        (candidate) => candidate.id === input.subscriptionId,
      );
      if (!subscription) {
        throw new SubscriptionNotFoundError();
      }
      if (subscription.isBillingManaged) {
        throw new SubscriptionBillingManagedError();
      }
      subscription.resume(now);
      await commerce.saveSubscription(subscription);
      return this.engine.subscriptionView(reader, subscription);
    });
  }
}
