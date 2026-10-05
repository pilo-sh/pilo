import {
  CatalogInvalidError,
  OfferGroupNotFoundError,
  OfferNotFoundError,
  PriceNotFoundError,
} from '../domain/errors.js';
import type { OfferGroup } from '../domain/offer-group.js';
import type {
  Clock,
  OfferGroupRepository,
  OfferRepository,
  PriceRepository,
  UpdateOfferGroupInput,
} from './catalog.types.js';

// Renames a group or sets its default offer: an offer of the group at one of its recurring
// prices, given to organizations with nothing active in the group.
export class UpdateOfferGroup {
  constructor(
    private readonly groups: OfferGroupRepository,
    private readonly offers: OfferRepository,
    private readonly prices: PriceRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UpdateOfferGroupInput): Promise<OfferGroup> {
    const group = await this.groups.findByKey(input.groupKey);
    if (!group) {
      throw new OfferGroupNotFoundError();
    }
    const now = this.clock();
    if (input.name !== undefined) {
      group.rename(input.name, now);
    }
    if (input.defaultOffer === null) {
      group.setDefault(null, now);
    } else if (input.defaultOffer !== undefined) {
      const offer = await this.offers.findByKey(input.defaultOffer.offerKey);
      if (!offer) {
        throw new OfferNotFoundError();
      }
      const price = await this.prices.findById(input.defaultOffer.priceId);
      if (!price || price.offerId !== offer.id) {
        throw new PriceNotFoundError();
      }
      if (offer.groupId !== group.id || price.type !== 'recurring') {
        throw new CatalogInvalidError(
          'The default offer is an offer of the group, at a recurring price',
        );
      }
      group.setDefault({ offerId: offer.id, priceId: price.id }, now);
    }
    await this.groups.save(group);
    return group;
  }
}
