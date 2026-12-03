import type { FindProducts } from '@pilo/catalog';
import type { BillingCatalogProducts } from '@pilo/billing';

// Connects the billing domain to the catalog: the products a discount may be restricted to.
export class CatalogBillingProducts implements BillingCatalogProducts {
  constructor(private readonly findProducts: FindProducts) {}

  existing(productIds: string[]): Promise<string[]> {
    return this.findProducts.existing({ productIds });
  }
}
