import type { ProductGroup } from '../domain/product-group.js';
import type { ProductGroupRepository } from './catalog.types.js';

export class ListProductGroups {
  constructor(private readonly groups: ProductGroupRepository) {}

  execute(): Promise<ProductGroup[]> {
    return this.groups.list();
  }
}
