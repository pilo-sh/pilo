import type { FindPrice } from '@pilo-platform/catalog';
import type { BillingCatalogPrices, BillingComparablePrice } from '@pilo-platform/billing';

// Connects the billing domain to the catalog: the commercial declaration a provider price must
// match.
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
