import type { Product } from '../domain/product.js';
import type {
  CatalogSettingsRepository,
  PriceRepository,
  ProductRepository,
  ProductRevisionRepository,
  ProductTranslationRepository,
  PublicationDescription,
} from './catalog.types.js';

// Products and their prices as a payment provider is told about them (#437), for the domains
// that mirror the catalog elsewhere. Buyers read the provider's product at checkout and on
// their invoices: it takes the name and short description of the current revision in the
// instance's default locale, and the product's own name without one.
export class DescribePublication {
  constructor(
    private readonly deps: {
      products: ProductRepository;
      revisions: ProductRevisionRepository;
      translations: ProductTranslationRepository;
      prices: PriceRepository;
      settings: CatalogSettingsRepository;
    },
  ) {}

  // null when the product does not exist.
  async product(input: { productId: string }): Promise<PublicationDescription | null> {
    const product = await this.deps.products.findById(input.productId);
    return product ? this.describe(product) : null;
  }

  // The product a price belongs to; null when the price does not exist.
  async productOfPrice(input: { priceId: string }): Promise<PublicationDescription | null> {
    const price = await this.deps.prices.findById(input.priceId);
    return price ? this.product({ productId: price.productId }) : null;
  }

  async products(): Promise<PublicationDescription[]> {
    const products = await this.deps.products.list();
    return Promise.all(products.map((product) => this.describe(product)));
  }

  private async describe(product: Product): Promise<PublicationDescription> {
    const { revisions, translations, prices, settings } = this.deps;
    const revision = await revisions.findByNumber(product.id, product.currentRevision);
    const locale = (await settings.get()).defaultLocale;
    const translation = revision
      ? (await translations.listForRevisions([revision.id])).find(
          (candidate) => candidate.toState().locale === locale,
        )
      : undefined;
    const content = translation?.toState();
    return {
      productId: product.id,
      name: content?.name ?? product.name,
      description: content?.shortDescription ?? content?.description ?? null,
      active: product.active,
      prices: (await prices.listForProduct(product.id)).map((price) => price.toState()),
    };
  }
}
