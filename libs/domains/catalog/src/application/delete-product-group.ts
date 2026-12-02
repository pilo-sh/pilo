import { ProductGroupInUseError, ProductGroupNotFoundError } from '../domain/errors.js';
import type { ProductGroupRepository } from './catalog.types.js';

// Only an empty group can be deleted.
export class DeleteProductGroup {
  constructor(private readonly groups: ProductGroupRepository) {}

  async execute(input: { groupKey: string }): Promise<void> {
    const group = await this.groups.findByKey(input.groupKey);
    if (!group) {
      throw new ProductGroupNotFoundError();
    }
    if (await this.groups.hasProducts(group.id)) {
      throw new ProductGroupInUseError();
    }
    await this.groups.delete(group.id);
  }
}
