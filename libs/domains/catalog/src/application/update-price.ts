import { PriceNotFoundError } from '../domain/errors.js';
import { assertCadenceFree } from './price-cadence.js';
import type { Metadata } from '../domain/catalog.types.js';
import type {
  Clock,
  MarketRepository,
  PriceRepository,
  PriceView,
  ProductChanges,
} from './catalog.types.js';

// Prices are immutable: only their availability, their metadata and their trial change.
export class UpdatePrice {
  constructor(
    private readonly prices: PriceRepository,
    private readonly markets: MarketRepository,
    private readonly clock: Clock = () => new Date(),
    private readonly changes?: ProductChanges,
  ) {}

  async execute(input: {
    priceId: string;
    active?: boolean;
    trialDays?: number | null;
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
    if (input.trialDays !== undefined) {
      price.setTrialDays(input.trialDays, now);
    }
    if (input.metadata !== undefined) {
      price.setMetadata(input.metadata, now);
    }
    await this.prices.save(price);
    await this.changes?.productChanged(price.productId);
    return { price, market: price.marketId ? await this.markets.findById(price.marketId) : null };
  }
}
