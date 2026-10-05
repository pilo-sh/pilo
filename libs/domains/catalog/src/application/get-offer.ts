import { OfferNotFoundError } from '../domain/errors.js';
import type { OfferViews } from './offer-views.js';
import type { OfferRepository, OfferView } from './catalog.types.js';

export class GetOffer {
  constructor(
    private readonly offers: OfferRepository,
    private readonly views: OfferViews,
  ) {}

  async execute(input: { offerKey: string }): Promise<OfferView> {
    const offer = await this.offers.findByKey(input.offerKey);
    if (!offer) {
      throw new OfferNotFoundError();
    }
    const [view] = await this.views.describe([offer]);
    return view!;
  }
}
