import { PRODUCT_KINDS } from '../domain/catalog.constants.js';
import type { PriceRefusal, ProductKind } from '../domain/catalog.types.js';
import {
  CatalogInvalidError,
  MarketNotFoundError,
  PriceCadenceTakenError,
  PriceNotFoundError,
  ProductInUseError,
  ProductKeyTakenError,
  ProductNotFoundError,
} from '../domain/errors.js';
import { priceRefusal } from '../domain/price.js';
import type { AddPrice } from './add-price.js';
import type { CreateProduct } from './create-product.js';
import type { DeleteProduct } from './delete-product.js';
import type { UpdatePrice } from './update-price.js';
import type {
  DraftPriceInput,
  DraftPriceResult,
  DraftProductInput,
  DraftProductResult,
  ProductRepository,
} from './catalog.types.js';

// Products and prices another domain drafts in the catalog (billing, from what a payment
// provider already sells), through the use cases the admin routes run: every rule of the catalog
// applies, and what it refuses is answered as a reason instead of thrown, for a caller that
// knows none of the catalog's errors. A drafted product is created not offered, without
// entitlement, allocation, group or translation: nothing becomes purchasable until the admin
// completes and activates it.
export class DraftProducts {
  constructor(
    private readonly deps: {
      products: ProductRepository;
      createProduct: CreateProduct;
      addPrice: AddPrice;
      deleteProduct: DeleteProduct;
      updatePrice: UpdatePrice;
    },
  ) {}

  // What the catalog refuses of such a price, before any is proposed; null when it can hold it.
  priceRefusal(price: Omit<DraftPriceInput, 'productId' | 'marketKey'>): PriceRefusal | null {
    return priceRefusal(price);
  }

  // null when the product does not exist.
  async product(input: { productId: string }): Promise<{ productId: string; key: string } | null> {
    const product = await this.deps.products.findById(input.productId);
    return product ? { productId: product.id, key: product.key } : null;
  }

  async createProduct(input: DraftProductInput): Promise<DraftProductResult> {
    if (!PRODUCT_KINDS.includes(input.kind as ProductKind)) {
      return { created: false, reason: 'INVALID' };
    }
    try {
      const { product } = await this.deps.createProduct.execute({
        key: input.key,
        name: input.name,
        kind: input.kind as ProductKind,
        entitlements: [],
        allocations: [],
        active: false,
      });
      return { created: true, productId: product.id, key: product.key };
    } catch (error) {
      if (error instanceof ProductKeyTakenError) {
        return { created: false, reason: 'KEY_TAKEN' };
      }
      if (error instanceof CatalogInvalidError) {
        return { created: false, reason: 'INVALID' };
      }
      throw error;
    }
  }

  async addPrice(input: DraftPriceInput): Promise<DraftPriceResult> {
    const product = await this.deps.products.findById(input.productId);
    if (!product) {
      return { added: false, reason: 'PRODUCT_NOT_FOUND' };
    }
    const { productId: _productId, ...price } = input;
    try {
      const added = await this.deps.addPrice.execute({ productKey: product.key, ...price });
      return { added: true, priceId: added.price.id };
    } catch (error) {
      if (error instanceof ProductNotFoundError) {
        return { added: false, reason: 'PRODUCT_NOT_FOUND' };
      }
      if (error instanceof MarketNotFoundError) {
        return { added: false, reason: 'MARKET_NOT_FOUND' };
      }
      if (error instanceof PriceCadenceTakenError) {
        return { added: false, reason: 'CADENCE_TAKEN' };
      }
      if (error instanceof CatalogInvalidError) {
        return { added: false, reason: 'INVALID' };
      }
      throw error;
    }
  }

  // Takes back a product drafted a moment ago, with its prices; one that was sold since, or is
  // gone, is left as it is.
  async discardProduct(input: { productId: string }): Promise<void> {
    const product = await this.deps.products.findById(input.productId);
    if (!product) {
      return;
    }
    try {
      await this.deps.deleteProduct.execute({ productKey: product.key });
    } catch (error) {
      if (!(error instanceof ProductInUseError) && !(error instanceof ProductNotFoundError)) {
        throw error;
      }
    }
  }

  // Stops offering a price drafted a moment ago: the catalog deletes no price.
  async withdrawPrice(input: { priceId: string }): Promise<void> {
    try {
      await this.deps.updatePrice.execute({ priceId: input.priceId, active: false });
    } catch (error) {
      if (!(error instanceof PriceNotFoundError)) {
        throw error;
      }
    }
  }
}
