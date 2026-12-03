import { PriceNotFoundError } from '../domain/errors.js';
import { assertCadenceFree } from './price-cadence.js';
import type { Metadata } from '../domain/catalog.types.js';
import type { Clock, MarketRepository, PriceRepository, PriceView } from './catalog.types.js';

// Prices are immutable: only their availability and their metadata change.
export class UpdatePrice {
  constructor(
    private readonly prices: PriceRepository,
    private readonly markets: MarketRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: {
    priceId: string;
    active?: boolean;
    metadata?: Metadata;
  }): Promise<PriceView> {
    const price = await this.prices.findById(input.priceId);
    if (!price) {
      throw new PriceNotFoundError();
    }
    const now = this.clock();
    if (input.active === true && !price.active) {
      await assertCadenceFree(this.prices, price);
    }
    if (input.active !== undefined) {
      price.setActive(input.active, now);
    }
    if (input.metadata !== undefined) {
      price.setMetadata(input.metadata, now);
    }
    await this.prices.save(price);
    return { price, market: price.marketId ? await this.markets.findById(price.marketId) : null };
  }
}
