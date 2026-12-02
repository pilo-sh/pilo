import { PriceNotFoundError, RevisionNotFoundError } from '../domain/errors.js';
import type { PendingChange } from '../domain/catalog.types.js';
import type { BillingPlan, CatalogLookups } from './catalog.types.js';

// The full change of a plan billing applies: the revision given, or the current revision of
// the price's product.
export async function resolveBillingPlan(
  lookups: CatalogLookups,
  plan: BillingPlan,
): Promise<Omit<PendingChange, 'effectiveAt'>> {
  const price = await lookups.prices.findById(plan.priceId);
  if (!price) {
    throw new PriceNotFoundError();
  }
  const product = await lookups.products.findById(price.productId);
  const revision = plan.revisionId
    ? await lookups.revisions.findById(plan.revisionId)
    : product
      ? await lookups.revisions.findByNumber(product.id, product.currentRevision)
      : null;
  if (!product || !revision || revision.productId !== product.id) {
    throw new RevisionNotFoundError();
  }
  return {
    productId: product.id,
    revisionId: revision.id,
    priceId: price.id,
    quantity: plan.quantity,
  };
}
