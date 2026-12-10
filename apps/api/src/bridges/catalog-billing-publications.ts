import type { CatalogPublicationDescription, DescribePublication } from '@pilo/catalog';
import type { BillingCatalogPublications, BillingPublishableProduct } from '@pilo/billing';

// Connects the billing domain to the catalog: the products and prices billing publishes to its
// payment provider (#437). Billing never reads the catalog's tables.
export class CatalogBillingPublications implements BillingCatalogPublications {
  constructor(private readonly describe: DescribePublication) {}

  async productOfPrice(priceId: string): Promise<BillingPublishableProduct | null> {
    const product = await this.describe.productOfPrice({ priceId });
    return product ? toPublishable(product) : null;
  }

  async product(productId: string): Promise<BillingPublishableProduct | null> {
    const product = await this.describe.product({ productId });
    return product ? toPublishable(product) : null;
  }

  async products(): Promise<BillingPublishableProduct[]> {
    return (await this.describe.products()).map(toPublishable);
  }
}

function toPublishable(product: CatalogPublicationDescription): BillingPublishableProduct {
  return {
    productId: product.productId,
    name: product.name,
    description: product.description,
    active: product.active,
    prices: product.prices.map((price) => ({
      priceId: price.id,
      type: price.type,
      amount: price.amount,
      currency: price.currency,
      interval: price.interval,
      intervalCount: price.intervalCount,
      active: price.active,
    })),
  };
}
