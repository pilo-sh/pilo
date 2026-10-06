import { PriceNotFoundError, RevisionNotFoundError } from '../domain/errors.js';
import type { PendingChange } from '../domain/catalog.types.js';
import type { BillingPlan, CatalogLookups } from './catalog.types.js';

// The full change of a plan billing applies: the revision given, or the current revision of
// the price's offer.
export async function resolveBillingPlan(
  lookups: CatalogLookups,
  plan: BillingPlan,
): Promise<Omit<PendingChange, 'effectiveAt'>> {
  const price = await lookups.prices.findById(plan.priceId);
  if (!price) {
    throw new PriceNotFoundError();
  }
  const offer = await lookups.offers.findById(price.offerId);
  const revision = plan.revisionId
    ? await lookups.revisions.findById(plan.revisionId)
    : offer
      ? await lookups.revisions.findByNumber(offer.id, offer.currentRevision)
      : null;
  if (!offer || !revision || revision.offerId !== offer.id) {
    throw new RevisionNotFoundError();
  }
  return { offerId: offer.id, revisionId: revision.id, priceId: price.id, quantity: plan.quantity };
}
