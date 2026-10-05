import { generateId } from '@pilo-platform/ids';
import { MARKET_ID_PREFIX } from '../domain/catalog.constants.js';
import { MarketKeyTakenError } from '../domain/errors.js';
import { Market } from '../domain/market.js';
import { assertCountriesFree } from './market-countries.js';
import type { Clock, CreateMarketInput, MarketRepository } from './catalog.types.js';

export class CreateMarket {
  constructor(
    private readonly markets: MarketRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CreateMarketInput): Promise<Market> {
    const market = Market.create({ id: generateId(MARKET_ID_PREFIX), ...input, now: this.clock() });
    await assertCountriesFree(this.markets, market);
    if ((await this.markets.insert(market)) === 'key_taken') {
      throw new MarketKeyTakenError();
    }
    return market;
  }
}
