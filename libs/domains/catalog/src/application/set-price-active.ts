import { PriceNotFoundError } from '../domain/errors.js';
import type { Price } from '../domain/price.js';
import type { Clock, PriceRepository } from './catalog.types.js';

// Prices are immutable: only their availability changes.
export class SetPriceActive {
  constructor(
    private readonly prices: PriceRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { priceId: string; active: boolean }): Promise<Price> {
    const price = await this.prices.findById(input.priceId);
    if (!price) {
      throw new PriceNotFoundError();
    }
    price.setActive(input.active, this.clock());
    await this.prices.save(price);
    return price;
  }
}
