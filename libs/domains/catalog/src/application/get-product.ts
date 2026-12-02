import { ProductNotFoundError } from '../domain/errors.js';
import type { ProductViews } from './product-views.js';
import type { ProductRepository, ProductView } from './catalog.types.js';

export class GetProduct {
  constructor(
    private readonly products: ProductRepository,
    private readonly views: ProductViews,
  ) {}

  async execute(input: { productKey: string }): Promise<ProductView> {
    const product = await this.products.findByKey(input.productKey);
    if (!product) {
      throw new ProductNotFoundError();
    }
    const [view] = await this.views.describe([product]);
    return view!;
  }
}
