import type { BillingCatalogPurchases } from '@pilo-platform/billing';
import type { RecordBillingPurchase } from '@pilo-platform/catalog';

// Connects the billing worker to the catalog: a paid sale becomes a catalog purchase, once per
// billing purchase.
export class CatalogBillingPurchases implements BillingCatalogPurchases {
  constructor(private readonly recordPurchase: RecordBillingPurchase) {}

  record(input: {
    organizationId: string;
    revisionId: string;
    priceId: string;
    quantity: number;
    reference: string;
  }): Promise<{ purchaseId: string }> {
    return this.recordPurchase.execute(input);
  }
}
