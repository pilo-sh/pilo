import { OfferNotFoundError } from '../domain/errors.js';
import type {
  OfferRepository,
  OfferRevisionRepository,
  OfferView,
  PriceRepository,
} from './catalog.types.js';

export class GetOffer {
  constructor(
    private readonly offers: OfferRepository,
    private readonly revisions: OfferRevisionRepository,
    private readonly prices: PriceRepository,
  ) {}

  async execute(input: { offerKey: string }): Promise<OfferView> {
    const offer = await this.offers.findByKey(input.offerKey);
    if (!offer) {
      throw new OfferNotFoundError();
    }
    const [revisions, prices] = await Promise.all([
      this.revisions.listForOffer(offer.id),
      this.prices.listForOffer(offer.id),
    ]);
    return { offer, revisions, prices };
  }
}
