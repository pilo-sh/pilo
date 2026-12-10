import type { DraftProducts } from '@pilo/catalog';
import type { BillingCatalogDrafts, BillingComparablePrice } from '@pilo/billing';

// Connects the billing domain to the catalog: the products and prices billing creates there when
// an admin imports what the payment provider already sells (#437). They are created through the
// catalog's own use cases, never in its tables; billing knows none of the catalog's errors.
export class CatalogBillingDrafts implements BillingCatalogDrafts {
  constructor(private readonly drafts: DraftProducts) {}

  priceRefusal(price: BillingComparablePrice): ReturnType<BillingCatalogDrafts['priceRefusal']> {
    return this.drafts.priceRefusal(toDraftPrice(price))?.field ?? null;
  }

  product(productId: string): ReturnType<BillingCatalogDrafts['product']> {
    return this.drafts.product({ productId });
  }

  createProduct(input: {
    key: string;
    name: string;
    kind: string;
  }): ReturnType<BillingCatalogDrafts['createProduct']> {
    return this.drafts.createProduct(input);
  }

  addPrice(input: {
    productId: string;
    marketKey: string | null;
    price: BillingComparablePrice;
  }): ReturnType<BillingCatalogDrafts['addPrice']> {
    return this.drafts.addPrice({
      productId: input.productId,
      marketKey: input.marketKey,
      ...toDraftPrice(input.price),
    });
  }

  discardProduct(productId: string): Promise<void> {
    return this.drafts.discardProduct({ productId });
  }

  withdrawPrice(priceId: string): Promise<void> {
    return this.drafts.withdrawPrice({ priceId });
  }
}

// A catalog price is created active: `active` is not the caller's to choose.
function toDraftPrice(price: BillingComparablePrice) {
  return {
    type: price.type,
    amount: price.amount,
    currency: price.currency,
    interval: price.interval,
    intervalCount: price.intervalCount,
  };
}
