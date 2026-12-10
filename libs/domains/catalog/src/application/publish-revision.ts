import { generateId } from '@pilo/ids';
import { PRODUCT_REVISION_ID_PREFIX } from '../domain/catalog.constants.js';
import { ProductNotFoundError } from '../domain/errors.js';
import { ProductRevision } from '../domain/product-revision.js';
import type {
  Clock,
  ProductChanges,
  ProductInput,
  ProductRepository,
  ProductRevisionRepository,
} from './catalog.types.js';

// A new revision is offered to new customers; existing ones keep theirs until migrated.
export class PublishRevision {
  constructor(
    private readonly products: ProductRepository,
    private readonly revisions: ProductRevisionRepository,
    private readonly clock: Clock = () => new Date(),
    private readonly changes?: ProductChanges,
  ) {}

  async execute(input: ProductInput & { productKey: string }): Promise<ProductRevision> {
    const product = await this.products.findByKey(input.productKey);
    if (!product) {
      throw new ProductNotFoundError();
    }
    const now = this.clock();
    const existing = await this.revisions.listForProduct(product.id);
    const knownTypes = await this.revisions.entitlementTypes();
    const revision = ProductRevision.create({
      id: generateId(PRODUCT_REVISION_ID_PREFIX),
      productId: product.id,
      number: Math.max(0, ...existing.map((candidate) => candidate.number)) + 1,
      entitlements: input.entitlements,
      allocations: input.allocations,
      knownTypes,
      now,
    });
    product.publishRevision(revision.number, now);
    await this.revisions.publish(product, revision);
    // The new revision has its own translations: what describes the product may change.
    await this.changes?.productChanged(product.id);
    return revision;
  }
}
