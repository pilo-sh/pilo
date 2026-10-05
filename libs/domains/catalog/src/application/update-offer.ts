import { OfferNotFoundError } from '../domain/errors.js';
import type { Offer } from '../domain/offer.js';
import type { Clock, OfferRepository } from './catalog.types.js';

// Renames an offer or stops offering it (existing customers keep it).
export class UpdateOffer {
  constructor(
    private readonly offers: OfferRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { offerKey: string; name?: string; active?: boolean }): Promise<Offer> {
    const offer = await this.offers.findByKey(input.offerKey);
    if (!offer) {
      throw new OfferNotFoundError();
    }
    offer.change(input, this.clock());
    await this.offers.save(offer);
    return offer;
  }
}
