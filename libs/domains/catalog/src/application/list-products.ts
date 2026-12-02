import type { ProductViews } from './product-views.js';
import type { ProductRepository, ProductView } from './catalog.types.js';

export class ListProducts {
  constructor(
    private readonly products: ProductRepository,
    private readonly views: ProductViews,
  ) {}

  async execute(): Promise<ProductView[]> {
    return this.views.describe(await this.products.list());
  }
}
