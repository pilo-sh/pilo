import { generateId } from '@pilo/ids';
import { oneTimeAllocations } from '../domain/allocations.js';
import { PURCHASE_ID_PREFIX } from '../domain/catalog.constants.js';
import { CatalogInvalidError } from '../domain/errors.js';
import { Purchase } from '../domain/purchase.js';
import type { CommerceEngine } from './commerce-engine.js';
import type { Clock, CommerceStore, RecordBillingPurchaseInput } from './catalog.types.js';

// A purchase billing confirmed paid: the revision and price of the sale's snapshot, recorded
// once per reference, so a retry after a crash never creates a second one. It grants the
// revision's one-time allocations like any purchase.
export class RecordBillingPurchase {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: RecordBillingPurchaseInput): Promise<{ purchaseId: string }> {
    const now = this.clock();
    return this.store.forOrganization(input.organizationId, async (commerce) => {
      const recorded = (await commerce.purchases()).find(
        (purchase) => purchase.reference === input.reference,
      );
      if (recorded) {
        return { purchaseId: recorded.id };
      }
      const reader = this.engine.reader(commerce);
      const revision = await reader.revision(input.revisionId);
      const price = await reader.price(input.priceId);
      if (price.productId !== revision.productId || price.type !== 'one_time') {
        throw new CatalogInvalidError("A one-time price of the revision's product is required");
      }
      const product = await reader.product(revision.productId);
      await this.engine.sync(commerce, reader, now);
      await this.engine.assertGroupAvailable(commerce, reader, product);
      const purchase = Purchase.complete({
        id: generateId(PURCHASE_ID_PREFIX),
        organizationId: input.organizationId,
        productId: product.id,
        revisionId: revision.id,
        priceId: price.id,
        quantity: input.quantity,
        reference: input.reference,
        now,
      });
      await commerce.insertPurchase(purchase);
      await commerce.grant(
        { organizationId: input.organizationId, purchaseId: purchase.id },
        oneTimeAllocations({
          ownerId: purchase.id,
          definitions: revision.allocations,
          quantity: purchase.quantity,
          at: now,
          reason: 'purchase',
        }),
        now,
      );
      return { purchaseId: purchase.id };
    });
  }
}
