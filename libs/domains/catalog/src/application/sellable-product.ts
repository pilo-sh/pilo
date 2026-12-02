import type { PriceType } from '../domain/catalog.types.js';
import {
  CatalogInvalidError,
  ProductNotFoundError,
  PriceNotFoundError,
  RevisionNotFoundError,
} from '../domain/errors.js';
import type { ProductRevision } from '../domain/product-revision.js';
import type { Product } from '../domain/product.js';
import type { Price } from '../domain/price.js';
import type {
  ProductRepository,
  ProductRevisionRepository,
  PriceRepository,
} from './catalog.types.js';

// A product that can be sold now: active, at one of its active prices of the expected type,
// with its current revision.
export async function sellableProduct(
  repositories: {
    products: Pick<ProductRepository, 'findByKey'>;
    revisions: Pick<ProductRevisionRepository, 'findByNumber'>;
    prices: Pick<PriceRepository, 'findById'>;
  },
  input: { productKey: string; priceId: string; priceType: PriceType },
): Promise<{ product: Product; revision: ProductRevision; price: Price }> {
  const product = await repositories.products.findByKey(input.productKey);
  if (!product) {
    throw new ProductNotFoundError();
  }
  if (!product.active) {
    throw new CatalogInvalidError('This product is no longer offered');
  }
  const price = await repositories.prices.findById(input.priceId);
  if (!price || price.productId !== product.id) {
    throw new PriceNotFoundError();
  }
  if (!price.active || price.type !== input.priceType) {
    throw new CatalogInvalidError(
      `An active ${input.priceType.replace('_', '-')} price of this product is required`,
    );
  }
  const revision = await repositories.revisions.findByNumber(product.id, product.currentRevision);
  if (!revision) {
    throw new RevisionNotFoundError();
  }
  return { product, revision, price };
}
