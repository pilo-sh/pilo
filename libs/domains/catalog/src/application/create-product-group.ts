import { generateId } from '@pilo/ids';
import { PRODUCT_GROUP_ID_PREFIX } from '../domain/catalog.constants.js';
import { ProductGroupKeyTakenError } from '../domain/errors.js';
import { ProductGroup } from '../domain/product-group.js';
import type { Clock, CreateProductGroupInput, ProductGroupRepository } from './catalog.types.js';

export class CreateProductGroup {
  constructor(
    private readonly groups: ProductGroupRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CreateProductGroupInput): Promise<ProductGroup> {
    const group = ProductGroup.create({
      id: generateId(PRODUCT_GROUP_ID_PREFIX),
      ...input,
      now: this.clock(),
    });
    if ((await this.groups.insert(group)) === 'key_taken') {
      throw new ProductGroupKeyTakenError();
    }
    return group;
  }
}
