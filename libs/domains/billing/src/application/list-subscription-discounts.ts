import { discountApplies, subscriptionMrr } from '../domain/revenue.js';
import { pricesOf } from './revenue-journal.js';
import type { CatalogPrices, SalesStore, SubscriptionDiscountView } from './billing.types.js';

// Admin: the discounts of these catalog subscriptions, across organizations, with the code their
// checkout used and their MRR after the discount (ADR-017 § 3).
export class ListSubscriptionDiscounts {
  constructor(
    private readonly sales: SalesStore,
    private readonly prices: CatalogPrices,
  ) {}

  async execute(catalogSubscriptionIds: string[]): Promise<SubscriptionDiscountView[]> {
    if (catalogSubscriptionIds.length === 0) {
      return [];
    }
    const discounted = await this.sales.discountedSubscriptions(catalogSubscriptionIds);
    const priceOf = await pricesOf(
      this.prices,
      discounted.map(({ subscription }) => subscription.toState().catalogPriceId),
    );
    return discounted.flatMap(({ subscription, promotionCode }) => {
      const state = subscription.toState();
      if (!state.catalogSubscriptionId || !state.discount) {
        return [];
      }
      const price = priceOf(state.catalogPriceId);
      return [
        {
          catalogSubscriptionId: state.catalogSubscriptionId,
          discountId: state.discount.discountId,
          promotionCode,
          percentOff: state.discount.percentOff,
          amountOff: state.discount.amountOff,
          currency: state.discount.currency,
          endsAt: state.discount.endsAt,
          active: discountApplies(state),
          mrr:
            price && state.status !== 'ENDED'
              ? { currency: price.currency, amount: subscriptionMrr(price, state) }
              : null,
        },
      ];
    });
  }
}
