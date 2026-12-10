import { pageSlice, type PageRequest, type PageSlice } from '@pilo/pagination';
import type { BillingSubscription } from '../domain/billing-subscription.js';
import type { BillingAccess } from './billing-access.js';
import type { SalesStore } from './billing.types.js';

// The organization's paid subscriptions, for its billing page: one page, oldest first.
export class ListBillingSubscriptions {
  constructor(
    private readonly access: BillingAccess,
    private readonly store: SalesStore,
  ) {}

  async execute(input: {
    sessionToken: string;
    organizationId: string;
    page: PageRequest;
  }): Promise<PageSlice<BillingSubscription>> {
    await this.access.assertBillingManager(input.sessionToken, input.organizationId);
    const rows = await this.store.forOrganization(input.organizationId, (sales) =>
      sales.subscriptionsPage(input.page),
    );
    return pageSlice(rows, input.page);
  }
}
