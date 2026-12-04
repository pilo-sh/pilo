import type { DescribeOffer } from '@pilo/catalog';
import type { BillingCatalogOffer, BillingCatalogOffers } from '@pilo/billing';

// Connects billing's checkout links to the catalog: the price a link sells, with its product
// and market (ADR-017 § 4).
export class CatalogBillingOffers implements BillingCatalogOffers {
  constructor(private readonly describeOffer: DescribeOffer) {}

  async describe(priceId: string): Promise<BillingCatalogOffer | null> {
    const offer = await this.describeOffer.execute({ priceId });
    if (!offer) {
      return null;
    }
    return {
      priceId: offer.priceId,
      productId: offer.productId,
      productKey: offer.productKey,
      marketKey: offer.marketKey,
      type: offer.type,
      amount: offer.amount,
      currency: offer.currency,
      interval: offer.interval,
      intervalCount: offer.intervalCount,
      trialDays: offer.trialDays,
      available: offer.available,
    };
  }
}
