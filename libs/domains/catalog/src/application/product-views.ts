import type { Product } from '../domain/product.js';
import type {
  MarketRepository,
  ProductGroupRepository,
  ProductRevisionRepository,
  ProductTranslationRepository,
  ProductView,
  PriceRepository,
} from './catalog.types.js';

// Describes products for the admin: group, revisions, translations and prices with markets.
export class ProductViews {
  constructor(
    private readonly repositories: {
      revisions: ProductRevisionRepository;
      prices: PriceRepository;
      groups: ProductGroupRepository;
      markets: MarketRepository;
      translations: ProductTranslationRepository;
    },
  ) {}

  async describe(products: Product[]): Promise<ProductView[]> {
    const markets = new Map(
      (await this.repositories.markets.list()).map((market) => [market.id, market]),
    );
    const groups = new Map(
      (await this.repositories.groups.list()).map((group) => [group.id, group]),
    );
    return Promise.all(
      products.map(async (product) => {
        const [revisions, prices] = await Promise.all([
          this.repositories.revisions.listForProduct(product.id),
          this.repositories.prices.listForProduct(product.id),
        ]);
        const translations = await this.repositories.translations.listForRevisions(
          revisions.map((revision) => revision.id),
        );
        return {
          product,
          group: product.groupId ? (groups.get(product.groupId) ?? null) : null,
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
