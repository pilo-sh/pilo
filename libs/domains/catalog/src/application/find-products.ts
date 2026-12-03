import type { ProductRepository } from './catalog.types.js';

// The catalog products that exist among some ids, for the domains that refer to products (a
// billing discount restricted to some of them).
export class FindProducts {
  constructor(private readonly products: ProductRepository) {}

  async existing(input: { productIds: string[] }): Promise<string[]> {
    const ids = [...new Set(input.productIds)];
    const found = await Promise.all(ids.map((id) => this.products.findById(id)));
    return ids.filter((_, index) => found[index] !== null);
  }
}
