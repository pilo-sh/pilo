import type { ListPastDueSubscriptions } from '@pilo/billing';
import type { CatalogPaymentHealth } from '@pilo/catalog';

// Connects the catalog's Sales list to billing: subscriptions whose renewal failed.
export class BillingPaymentHealth implements CatalogPaymentHealth {
  constructor(private readonly listPastDue: ListPastDueSubscriptions) {}

  async pastDue(): Promise<{ subscriptionId: string; graceEndsAt: Date | null }[]> {
    return (await this.listPastDue.execute()).map((entry) => ({
      subscriptionId: entry.catalogSubscriptionId,
      graceEndsAt: entry.graceEndsAt,
    }));
  }
}
