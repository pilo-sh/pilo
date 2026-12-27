import type { PriceRepository, ProductRepository } from './catalog.types.js';

// The catalog products that exist among some ids, for the domains that refer to products (a
// billing discount restricted to some of them), and the prices of products (the admin analytics
// filtered by product, #543).
export class FindProducts {
  constructor(
    private readonly products: ProductRepository,
    private readonly prices: PriceRepository,
  ) {}

  async existing(input: { productIds: string[] }): Promise<string[]> {
    const ids = [...new Set(input.productIds)];
    const found = await Promise.all(ids.map((id) => this.products.findById(id)));
    return ids.filter((_, index) => found[index] !== null);
  }

  // Every price of these products, archived ones included: past sales keep their price.
  async priceIds(input: { productIds: string[] }): Promise<string[]> {
    const ids = [...new Set(input.productIds)];
    const prices = await Promise.all(ids.map((id) => this.prices.listForProduct(id)));
    return prices.flat().map((price) => price.id);
  }
}
