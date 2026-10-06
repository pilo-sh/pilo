import type { BillingSubscription } from '../domain/billing-subscription.js';
import type { BillingAccess } from './billing-access.js';
import type { SalesStore } from './billing.types.js';

// The organization's paid subscriptions, for its billing page.
export class ListBillingSubscriptions {
  constructor(
    private readonly access: BillingAccess,
    private readonly store: SalesStore,
  ) {}

  async execute(input: {
    sessionToken: string;
    organizationId: string;
  }): Promise<BillingSubscription[]> {
    await this.access.assertBillingManager(input.sessionToken, input.organizationId);
    return this.store.forOrganization(input.organizationId, (sales) => sales.listSubscriptions());
  }
}
