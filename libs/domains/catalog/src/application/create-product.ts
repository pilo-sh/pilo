import { generateId } from '@pilo/ids';
import { PRODUCT_ID_PREFIX, PRODUCT_REVISION_ID_PREFIX } from '../domain/catalog.constants.js';
import { ProductGroupNotFoundError, ProductKeyTakenError } from '../domain/errors.js';
import { ProductRevision } from '../domain/product-revision.js';
import { Product } from '../domain/product.js';
import type {
  Clock,
  CreateProductInput,
  ProductGroupRepository,
  ProductRepository,
  ProductRevisionRepository,
  ProductView,
} from './catalog.types.js';

// Creates a product with its first revision, optionally in a group.
export class CreateProduct {
  constructor(
    private readonly products: ProductRepository,
    private readonly revisions: ProductRevisionRepository,
    private readonly groups: ProductGroupRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CreateProductInput): Promise<ProductView> {
    const now = this.clock();
    const group = input.groupKey ? await this.groups.findByKey(input.groupKey) : null;
    if (input.groupKey && !group) {
      throw new ProductGroupNotFoundError();
    }
    const product = Product.create({
      id: generateId(PRODUCT_ID_PREFIX),
      key: input.key,
      name: input.name,
      kind: input.kind,
      groupId: group?.id ?? null,
      metadata: input.metadata,
      visibility: input.visibility,
      active: input.active,
      now,
    });
    const revision = ProductRevision.create({
      id: generateId(PRODUCT_REVISION_ID_PREFIX),
      productId: product.id,
      number: 1,
      entitlements: input.entitlements,
      allocations: input.allocations,
      knownTypes: await this.revisions.entitlementTypes(),
      now,
    });
    if ((await this.products.insert(product, revision)) === 'key_taken') {
      throw new ProductKeyTakenError();
    }
    return { product, group, revisions: [revision], translations: [], prices: [] };
  }
}
