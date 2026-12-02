import { SubscriptionNotFoundError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import type { Clock, CommerceStore } from './catalog.types.js';

// The paid subscription ended at the provider: it ends here, and the catalog's own group rules
// decide what follows (the group's default product, if any). Billing never chooses a fallback.
export class EndBillingSubscription {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: { organizationId: string; reference: string }): Promise<{ ended: boolean }> {
    const now = this.clock();
    return this.store.forOrganization(input.organizationId, async (commerce) => {
      const subscription = (await commerce.subscriptions()).find(
        (candidate) => candidate.reference === input.reference,
      );
      if (!subscription) {
        throw new SubscriptionNotFoundError();
      }
      if (!subscription.isLive) {
        return { ended: false };
      }
      subscription.cancel('IMMEDIATE', now);
      await commerce.saveSubscription(subscription);
      const reader = this.engine.reader(commerce);
      await this.engine.ensureDefaultProducts(commerce, reader, input.organizationId, now);
      return { ended: true };
    });
  }
}
