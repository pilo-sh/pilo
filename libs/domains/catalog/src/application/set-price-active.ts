import { PriceNotFoundError } from '../domain/errors.js';
import { assertCadenceFree } from './price-cadence.js';
import type { Clock, MarketRepository, PriceRepository, PriceView } from './catalog.types.js';

// Prices are immutable: only their availability changes.
export class SetPriceActive {
  constructor(
    private readonly prices: PriceRepository,
    private readonly markets: MarketRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { priceId: string; active: boolean }): Promise<PriceView> {
    const price = await this.prices.findById(input.priceId);
    if (!price) {
      throw new PriceNotFoundError();
    }
    if (input.active && !price.active) {
      await assertCadenceFree(this.prices, price);
    }
    price.setActive(input.active, this.clock());
    await this.prices.save(price);
    return { price, market: price.marketId ? await this.markets.findById(price.marketId) : null };
  }
}
