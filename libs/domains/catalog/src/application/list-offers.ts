import type { OfferViews } from './offer-views.js';
import type { OfferRepository, OfferView } from './catalog.types.js';

export class ListOffers {
  constructor(
    private readonly offers: OfferRepository,
    private readonly views: OfferViews,
  ) {}

  async execute(): Promise<OfferView[]> {
    return this.views.describe(await this.offers.list());
  }
}
