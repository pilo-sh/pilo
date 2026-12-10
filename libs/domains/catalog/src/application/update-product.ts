import {
  ProductGroupNotFoundError,
  ProductInUseError,
  ProductNotFoundError,
} from '../domain/errors.js';
import type { Metadata, ProductVisibility } from '../domain/catalog.types.js';
import type { Product } from '../domain/product.js';
import type {
  Clock,
  ProductChanges,
  ProductGroupRepository,
  ProductRepository,
} from './catalog.types.js';

// Renames a product, stops offering it (existing customers keep it), replaces its metadata, or
// moves a product never sold to another group.
export class UpdateProduct {
  constructor(
    private readonly products: ProductRepository,
    private readonly groups: ProductGroupRepository,
    private readonly clock: Clock = () => new Date(),
    private readonly changes?: ProductChanges,
  ) {}

  async execute(input: {
    productKey: string;
    name?: string;
    active?: boolean;
    groupKey?: string | null;
    metadata?: Metadata;
    visibility?: ProductVisibility;
  }): Promise<Product> {
    const product = await this.products.findByKey(input.productKey);
    if (!product) {
      throw new ProductNotFoundError();
    }
    const now = this.clock();
    if (input.groupKey !== undefined) {
      const group = input.groupKey === null ? null : await this.groups.findByKey(input.groupKey);
      if (input.groupKey !== null && !group) {
        throw new ProductGroupNotFoundError();
      }
      if ((group?.id ?? null) !== product.groupId) {
        if (await this.products.isSold(product.id)) {
          throw new ProductInUseError();
        }
        product.moveToGroup(group?.id ?? null, now);
      }
    }
    product.change(input, now);
    await this.products.save(product);
    await this.changes?.productChanged(product.id);
    return product;
  }
}
