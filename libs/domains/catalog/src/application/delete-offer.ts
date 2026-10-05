import { OfferInUseError, OfferNotFoundError } from '../domain/errors.js';
import type { OfferRepository } from './catalog.types.js';

// Only an offer never sold can be deleted; others are deactivated.
export class DeleteOffer {
  constructor(private readonly offers: OfferRepository) {}

  async execute(input: { offerKey: string }): Promise<void> {
    const offer = await this.offers.findByKey(input.offerKey);
    if (!offer) {
      throw new OfferNotFoundError();
    }
    if (await this.offers.isSold(offer.id)) {
      throw new OfferInUseError();
    }
    await this.offers.delete(offer.id);
  }
}
