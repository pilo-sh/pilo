import type { FindPrice } from '@pilo/catalog';
import type { BillingCatalogPrices, BillingComparablePrice } from '@pilo/billing';

// Connects the worker's billing domain to the catalog: the prices the revenue journal measures
// (MRR), like the API's bridge of the same name.
export class CatalogBillingPrices implements BillingCatalogPrices {
  constructor(private readonly findPrice: FindPrice) {}

  async find(priceId: string): Promise<BillingComparablePrice | null> {
    const price = await this.findPrice.execute({ priceId });
    if (!price) {
      return null;
    }
    return {
      type: price.type,
      amount: price.amount,
      currency: price.currency,
      interval: price.interval,
      intervalCount: price.intervalCount,
      active: price.active,
    };
  }
}
