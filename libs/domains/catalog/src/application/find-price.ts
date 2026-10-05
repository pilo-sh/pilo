import type { PriceState } from '../domain/catalog.types.js';
import type { PriceRepository } from './catalog.types.js';

// A catalog price by id, for the domains that rely on the catalog's commercial declaration
// (billing compares it with the provider's price).
export class FindPrice {
  constructor(private readonly prices: PriceRepository) {}

  async execute(input: { priceId: string }): Promise<PriceState | null> {
    return (await this.prices.findById(input.priceId))?.toState() ?? null;
  }
}
