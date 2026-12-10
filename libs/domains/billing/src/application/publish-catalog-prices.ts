import {
  CatalogPriceNotFoundError,
  CatalogProductNotFoundError,
  PriceNotPublishableError,
} from '../domain/errors.js';
import { PUBLICATION_PRICE_ERRORS } from './billing.constants.js';
import type { PriceMapping } from '../domain/price-mapping.js';
import type { ProviderAccess } from './provider-access.js';
import { publishPrice } from './publish-price.js';
import type {
  CatalogPublications,
  Clock,
  PricePublication,
  PublicationContext,
  PublicationStores,
  PublicationReport,
  PublishableProduct,
  PublishInput,
} from './billing.types.js';

// Publishes catalog prices to the active configuration's provider (#437): one price, or in one
// action every active price of a product or of the whole catalog that Pilo has not published
// yet. The admin copies no id.
export class PublishCatalogPrices {
  constructor(
    private readonly deps: PublicationStores & {
      access: ProviderAccess;
      catalog: CatalogPublications;
      clock?: Clock;
    },
  ) {}

  async price(input: { catalogPriceId: string }): Promise<PriceMapping> {
    const context = await this.context();
    const product = await this.deps.catalog.productOfPrice(input.catalogPriceId);
    const price = product?.prices.find((candidate) => candidate.priceId === input.catalogPriceId);
    if (!product || !price) {
      throw new CatalogPriceNotFoundError();
    }
    return (await publishPrice(this.deps, context, product, price)).mapping;
  }

  async all(input: PublishInput): Promise<PublicationReport> {
    const context = await this.context();
    const products = await this.products(input.productId);
    const items: PricePublication[] = [];
    for (const product of products.filter((candidate) => candidate.active)) {
      for (const price of product.prices.filter((candidate) => candidate.active)) {
        const item = { catalogPriceId: price.priceId, catalogProductId: product.productId };
        try {
          // One provider call after the other: a batch must not hit the provider's rate limit.
          // oxlint-disable-next-line no-await-in-loop
          const published = await publishPrice(this.deps, context, product, price);
          items.push({ ...item, ...published, reason: null, error: null });
        } catch (error) {
          // oxlint-disable-next-line no-await-in-loop
          const mapping = await this.deps.mappings.find(price.priceId, context.configuration.id);
          if (error instanceof PriceNotPublishableError) {
            items.push({ ...item, outcome: 'SKIPPED', mapping, reason: error.reason, error: null });
          } else if (PUBLICATION_PRICE_ERRORS.some((type) => error instanceof type)) {
            items.push({ ...item, outcome: 'FAILED', mapping, reason: null, error });
          } else {
            throw error;
          }
        }
      }
    }
    return { items };
  }

  private async context(): Promise<PublicationContext> {
    const { configuration, provider } = await this.deps.access.active();
    return {
      configuration,
      provider,
      tax: configuration.tax,
      replaceManual: false,
      now: this.deps.clock?.() ?? new Date(),
    };
  }

  private async products(productId: string | undefined): Promise<PublishableProduct[]> {
    if (productId === undefined) {
      return this.deps.catalog.products();
    }
    const product = await this.deps.catalog.product(productId);
    if (!product) {
      throw new CatalogProductNotFoundError();
    }
    return [product];
  }
}
