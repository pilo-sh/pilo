import { OfferGroupNotFoundError, OfferInUseError, OfferNotFoundError } from '../domain/errors.js';
import type { Offer } from '../domain/offer.js';
import type { Clock, OfferGroupRepository, OfferRepository } from './catalog.types.js';

// Renames an offer, stops offering it (existing customers keep it), or moves an offer never
// sold to another group.
export class UpdateOffer {
  constructor(
    private readonly offers: OfferRepository,
    private readonly groups: OfferGroupRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: {
    offerKey: string;
    name?: string;
    active?: boolean;
    groupKey?: string | null;
  }): Promise<Offer> {
    const offer = await this.offers.findByKey(input.offerKey);
    if (!offer) {
      throw new OfferNotFoundError();
    }
    const now = this.clock();
    if (input.groupKey !== undefined) {
      const group = input.groupKey === null ? null : await this.groups.findByKey(input.groupKey);
      if (input.groupKey !== null && !group) {
        throw new OfferGroupNotFoundError();
      }
      if ((group?.id ?? null) !== offer.groupId) {
        if (await this.offers.isSold(offer.id)) {
          throw new OfferInUseError();
        }
        offer.moveToGroup(group?.id ?? null, now);
      }
    }
    offer.change(input, now);
    await this.offers.save(offer);
    return offer;
  }
}
