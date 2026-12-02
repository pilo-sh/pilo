import { ProductInUseError, ProductNotFoundError } from '../domain/errors.js';
import type { ProductRepository } from './catalog.types.js';

// Only a product never sold can be deleted; others are deactivated.
export class DeleteProduct {
  constructor(private readonly products: ProductRepository) {}

  async execute(input: { productKey: string }): Promise<void> {
    const product = await this.products.findByKey(input.productKey);
    if (!product) {
      throw new ProductNotFoundError();
    }
    if (await this.products.isSold(product.id)) {
      throw new ProductInUseError();
    }
    await this.products.delete(product.id);
  }
}
