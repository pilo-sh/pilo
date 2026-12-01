import type { ListSubscriptionProviders } from '@pilo/billing';
import type { CatalogSubscriptionProviders } from '@pilo/catalog';

// Connects the catalog's admin commerce view to billing: the payment provider of each paid
// subscription.
export class BillingSubscriptionProviders implements CatalogSubscriptionProviders {
  constructor(private readonly listProviders: ListSubscriptionProviders) {}

  async providersOf(
    organizationId: string,
  ): Promise<{ subscriptionId: string; provider: string }[]> {
    return (await this.listProviders.execute(organizationId)).map((line) => ({
      subscriptionId: line.catalogSubscriptionId,
      provider: line.provider,
    }));
  }
}
