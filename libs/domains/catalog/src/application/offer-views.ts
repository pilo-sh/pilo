import type { Offer } from '../domain/offer.js';
import type {
  MarketRepository,
  OfferGroupRepository,
  OfferRevisionRepository,
  OfferTranslationRepository,
  OfferView,
  PriceRepository,
} from './catalog.types.js';

// Describes offers for the admin: group, revisions, translations and prices with markets.
export class OfferViews {
  constructor(
    private readonly repositories: {
      revisions: OfferRevisionRepository;
      prices: PriceRepository;
      groups: OfferGroupRepository;
      markets: MarketRepository;
      translations: OfferTranslationRepository;
    },
  ) {}

  async describe(offers: Offer[]): Promise<OfferView[]> {
    const markets = new Map(
      (await this.repositories.markets.list()).map((market) => [market.id, market]),
    );
    const groups = new Map(
      (await this.repositories.groups.list()).map((group) => [group.id, group]),
    );
    return Promise.all(
      offers.map(async (offer) => {
        const [revisions, prices] = await Promise.all([
          this.repositories.revisions.listForOffer(offer.id),
          this.repositories.prices.listForOffer(offer.id),
        ]);
        const translations = await this.repositories.translations.listForRevisions(
          revisions.map((revision) => revision.id),
        );
        return {
          offer,
          group: offer.groupId ? (groups.get(offer.groupId) ?? null) : null,
          revisions,
          translations,
          prices: prices.map((price) => ({
            price,
            market: price.marketId ? (markets.get(price.marketId) ?? null) : null,
          })),
        };
      }),
    );
  }
}
