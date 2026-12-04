import type {
  MarketRepository,
  OfferDescription,
  PriceRepository,
  ProductRepository,
} from './catalog.types.js';

// A price with its product and market, for a checkout link (ADR-017 § 4). Whether a given
// organization may buy it is decided at checkout.
export class DescribeOffer {
  constructor(
    private readonly deps: {
      prices: PriceRepository;
      products: ProductRepository;
      markets: MarketRepository;
    },
  ) {}

  async execute(input: { priceId: string }): Promise<OfferDescription | null> {
    const price = await this.deps.prices.findById(input.priceId);
    const product = price ? await this.deps.products.findById(price.productId) : null;
    if (!price || !product) {
      return null;
    }
    const state = price.toState();
    const market = state.marketId ? await this.deps.markets.findById(state.marketId) : null;
    return {
      priceId: state.id,
      productId: product.id,
      productKey: product.toState().key,
      marketKey: market?.toState().key ?? null,
      type: state.type,
      amount: state.amount,
      currency: state.currency,
      interval: state.interval,
      intervalCount: state.intervalCount,
      trialDays: state.trialDays,
      available: product.active && state.active,
    };
  }
}
