import { generateId } from '@pilo-platform/ids';
import { PRICE_ID_PREFIX } from '../domain/catalog.constants.js';
import { OfferNotFoundError } from '../domain/errors.js';
import { Price } from '../domain/price.js';
import type { AddPriceInput, Clock, OfferRepository, PriceRepository } from './catalog.types.js';

export class AddPrice {
  constructor(
    private readonly offers: OfferRepository,
    private readonly prices: PriceRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: AddPriceInput): Promise<Price> {
    const offer = await this.offers.findByKey(input.offerKey);
    if (!offer) {
      throw new OfferNotFoundError();
    }
    const { offerKey: _offerKey, ...price } = input;
    const created = Price.create({
      id: generateId(PRICE_ID_PREFIX),
      offerId: offer.id,
      ...price,
      now: this.clock(),
    });
    await this.prices.insert(created);
    return created;
  }
}
