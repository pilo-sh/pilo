import type { ListSubscriptionDiscounts } from '@pilo/billing';
import type {
  CatalogSubscriptionDiscountLine,
  CatalogSubscriptionDiscounts,
} from '@pilo/catalog';

// Connects the catalog's admin views to billing: the discount of each paid subscription, and
// its MRR after it (ADR-017 § 3).
export class BillingSubscriptionDiscounts implements CatalogSubscriptionDiscounts {
  constructor(private readonly listDiscounts: ListSubscriptionDiscounts) {}

  async discountsOf(subscriptionIds: string[]): Promise<CatalogSubscriptionDiscountLine[]> {
    return (await this.listDiscounts.execute(subscriptionIds)).map((line) => ({
      subscriptionId: line.catalogSubscriptionId,
      discountId: line.discountId,
      promotionCode: line.promotionCode,
      percentOff: line.percentOff,
      amountOff: line.amountOff,
      currency: line.currency,
      endsAt: line.endsAt,
      active: line.active,
      mrr: line.mrr,
    }));
  }
}
