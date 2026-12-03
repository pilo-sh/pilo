import { MarketNotFoundError, ProductNotFoundError } from '../domain/errors.js';
import { assertLocale, resolveTranslation } from '../domain/product-translation.js';
import type { Product } from '../domain/product.js';
import { resolvePrices } from '../domain/pricing.js';
import type {
  BrowseCatalogInput,
  CatalogEntry,
  CatalogSettingsRepository,
  MarketRepository,
  ProductGroupRepository,
  ProductRepository,
  ProductRevisionRepository,
  ProductTranslationRepository,
  PriceRepository,
} from './catalog.types.js';

// The catalog as a pricing page shows it (machine to machine, no person): active products
// available on the market (a private one only by its key, for a checkout link's page), with their description resolved for the locale and their prices
// resolved per cadence. The locale never affects prices.
export class BrowseCatalog {
  constructor(
    private readonly repositories: {
      products: ProductRepository;
      revisions: ProductRevisionRepository;
      prices: PriceRepository;
      groups: ProductGroupRepository;
      markets: MarketRepository;
      translations: ProductTranslationRepository;
      settings: CatalogSettingsRepository;
    },
  ) {}

  async list(input: BrowseCatalogInput): Promise<CatalogEntry[]> {
    const products = (await this.repositories.products.list()).filter(
      (product) => product.active && !product.isPrivate,
    );
    const entries = await this.entries(products, input);
    return entries.filter((entry) => entry.prices.length > 0);
  }

  async get(input: BrowseCatalogInput & { productKey: string }): Promise<CatalogEntry> {
    const product = await this.repositories.products.findByKey(input.productKey);
    const [entry] = product?.active ? await this.entries([product], input) : [];
    if (!entry || entry.prices.length === 0) {
      throw new ProductNotFoundError();
    }
    return entry;
  }

  private async entries(products: Product[], input: BrowseCatalogInput): Promise<CatalogEntry[]> {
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
      products.map(async (product) => {
        const revision = await this.repositories.revisions.findByNumber(
          product.id,
          product.currentRevision,
        );
        if (!revision) {
          return null;
        }
        const [prices, translations] = await Promise.all([
          this.repositories.prices.listForProduct(product.id),
          this.repositories.translations.listForRevisions([revision.id]),
        ]);
        return {
          product,
          group: product.groupId ? (groups.get(product.groupId) ?? null) : null,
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
