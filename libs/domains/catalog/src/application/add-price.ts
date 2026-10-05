import { generateId } from '@pilo-platform/ids';
import { PRICE_ID_PREFIX } from '../domain/catalog.constants.js';
import { MarketNotFoundError, OfferNotFoundError } from '../domain/errors.js';
import { Price } from '../domain/price.js';
import { assertCadenceFree } from './price-cadence.js';
import type {
  AddPriceInput,
  Clock,
  MarketRepository,
  OfferRepository,
  PriceRepository,
  PriceView,
} from './catalog.types.js';

// A price for a market, or the default price (no market). A market price is a commercial
// decision: Platform never converts currencies.
export class AddPrice {
  constructor(
    private readonly offers: OfferRepository,
    private readonly prices: PriceRepository,
    private readonly markets: MarketRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: AddPriceInput): Promise<PriceView> {
    const offer = await this.offers.findByKey(input.offerKey);
    if (!offer) {
      throw new OfferNotFoundError();
    }
    const market = input.marketKey ? await this.markets.findByKey(input.marketKey) : null;
    if (input.marketKey && !market) {
      throw new MarketNotFoundError();
    }
    const { offerKey: _offerKey, marketKey: _marketKey, ...price } = input;
    const created = Price.create({
      id: generateId(PRICE_ID_PREFIX),
      offerId: offer.id,
      marketId: market?.id ?? null,
      ...price,
      now: this.clock(),
    });
    await assertCadenceFree(this.prices, created);
    await this.prices.insert(created);
    return { price: created, market };
  }
}
