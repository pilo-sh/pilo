import type { Market } from '../domain/market.js';
import type { MarketRepository } from './catalog.types.js';

export class ListMarkets {
  constructor(private readonly markets: MarketRepository) {}

  execute(): Promise<Market[]> {
    return this.markets.list();
  }
}
