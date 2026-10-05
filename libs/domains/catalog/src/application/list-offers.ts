import type {
  OfferRepository,
  OfferRevisionRepository,
  OfferView,
  PriceRepository,
} from './catalog.types.js';

export class ListOffers {
  constructor(
    private readonly offers: OfferRepository,
    private readonly revisions: OfferRevisionRepository,
    private readonly prices: PriceRepository,
  ) {}

  async execute(): Promise<OfferView[]> {
    const offers = await this.offers.list();
    return Promise.all(
      offers.map(async (offer) => ({
        offer,
        revisions: await this.revisions.listForOffer(offer.id),
        prices: await this.prices.listForOffer(offer.id),
      })),
    );
  }
}
