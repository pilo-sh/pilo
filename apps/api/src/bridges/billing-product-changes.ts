import type { RequestProviderProductSync } from '@pilo/billing';
import type { CatalogProductChanges } from '@pilo/catalog';

// Connects the catalog to billing: when a product or one of its prices changes, billing brings
// what it published at its payment provider to what the catalog says now (#437). The catalog
// knows nothing of providers.
export class BillingProductChanges implements CatalogProductChanges {
  constructor(private readonly requestSync: RequestProviderProductSync) {}

  productChanged(productId: string): Promise<void> {
    return this.requestSync.execute({ catalogProductId: productId });
  }
}
