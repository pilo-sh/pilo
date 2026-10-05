import { MarketNotFoundError } from '../domain/errors.js';
import type { Market } from '../domain/market.js';
import { assertCountriesFree } from './market-countries.js';
import type { Clock, MarketRepository, UpdateMarketInput } from './catalog.types.js';

// The currency of a market never changes: its prices are expressed in it.
export class UpdateMarket {
  constructor(
    private readonly markets: MarketRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UpdateMarketInput): Promise<Market> {
    const market = await this.markets.findByKey(input.marketKey);
    if (!market) {
      throw new MarketNotFoundError();
    }
    market.change(input, this.clock());
    await assertCountriesFree(this.markets, market);
    await this.markets.save(market);
    return market;
  }
}
