import {
  CatalogInvalidError,
  ProductGroupNotFoundError,
  ProductNotFoundError,
  PriceNotFoundError,
} from '../domain/errors.js';
import type { ProductGroup } from '../domain/product-group.js';
import type {
  Clock,
  ProductGroupRepository,
  ProductRepository,
  PriceRepository,
  UpdateProductGroupInput,
} from './catalog.types.js';

// Renames a group or sets its default product: a product of the group at one of its recurring
// prices, given to organizations with nothing active in the group.
export class UpdateProductGroup {
  constructor(
    private readonly groups: ProductGroupRepository,
    private readonly products: ProductRepository,
    private readonly prices: PriceRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UpdateProductGroupInput): Promise<ProductGroup> {
    const group = await this.groups.findByKey(input.groupKey);
    if (!group) {
      throw new ProductGroupNotFoundError();
    }
    const now = this.clock();
    if (input.name !== undefined) {
      group.rename(input.name, now);
    }
    if (input.defaultProduct === null) {
      group.setDefault(null, now);
    } else if (input.defaultProduct !== undefined) {
      const product = await this.products.findByKey(input.defaultProduct.productKey);
      if (!product) {
        throw new ProductNotFoundError();
      }
      const price = await this.prices.findById(input.defaultProduct.priceId);
      if (!price || price.productId !== product.id) {
        throw new PriceNotFoundError();
      }
      if (product.groupId !== group.id || price.type !== 'recurring') {
        throw new CatalogInvalidError(
          'The default product is a product of the group, at a recurring price',
        );
      }
      group.setDefault({ productId: product.id, priceId: price.id }, now);
    }
    await this.groups.save(group);
    return group;
  }
}
