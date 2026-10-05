import { MarketNotFoundError, OfferNotFoundError } from '../domain/errors.js';
import { assertLocale, resolveTranslation } from '../domain/offer-translation.js';
import type { Offer } from '../domain/offer.js';
import { resolvePrices } from '../domain/pricing.js';
import type {
  BrowseCatalogInput,
  CatalogEntry,
  CatalogSettingsRepository,
  MarketRepository,
  OfferGroupRepository,
  OfferRepository,
  OfferRevisionRepository,
  OfferTranslationRepository,
  PriceRepository,
} from './catalog.types.js';

// The catalog as a pricing page shows it (machine to machine, no person): active offers
// available on the market, with their description resolved for the locale and their prices
// resolved per cadence. The locale never affects prices.
export class BrowseCatalog {
  constructor(
    private readonly repositories: {
      offers: OfferRepository;
      revisions: OfferRevisionRepository;
      prices: PriceRepository;
      groups: OfferGroupRepository;
      markets: MarketRepository;
      translations: OfferTranslationRepository;
      settings: CatalogSettingsRepository;
    },
  ) {}

  async list(input: BrowseCatalogInput): Promise<CatalogEntry[]> {
    const offers = (await this.repositories.offers.list()).filter((offer) => offer.active);
    const entries = await this.entries(offers, input);
    return entries.filter((entry) => entry.prices.length > 0);
  }

  async get(input: BrowseCatalogInput & { offerKey: string }): Promise<CatalogEntry> {
    const offer = await this.repositories.offers.findByKey(input.offerKey);
    const [entry] = offer?.active ? await this.entries([offer], input) : [];
    if (!entry || entry.prices.length === 0) {
      throw new OfferNotFoundError();
    }
    return entry;
  }

  private async entries(offers: Offer[], input: BrowseCatalogInput): Promise<CatalogEntry[]> {
    if (input.locale !== undefined) {
      assertLocale(input.locale);
    }
    const market = input.marketKey
      ? await this.repositories.markets.findByKey(input.marketKey)
      : null;
    if (input.marketKey && !market?.active) {
      throw new MarketNotFoundError();
    }
    const settings = await this.repositories.settings.get();
    const groups = new Map(
      (await this.repositories.groups.list()).map((group) => [group.id, group]),
    );
    const entries = await Promise.all(
      offers.map(async (offer) => {
        const revision = await this.repositories.revisions.findByNumber(
          offer.id,
          offer.currentRevision,
        );
        if (!revision) {
          return null;
        }
        const [prices, translations] = await Promise.all([
          this.repositories.prices.listForOffer(offer.id),
          this.repositories.translations.listForRevisions([revision.id]),
        ]);
        return {
          offer,
          group: offer.groupId ? (groups.get(offer.groupId) ?? null) : null,
          revision,
          translation: resolveTranslation(
            translations,
            input.locale ?? null,
            settings.defaultLocale,
          ),
          prices: resolvePrices(prices, market).map((price) => ({
            price,
            market: price.marketId ? market : null,
          })),
        };
      }),
    );
    return entries.filter((entry): entry is CatalogEntry => entry !== null);
  }
}
