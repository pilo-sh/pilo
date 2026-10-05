import type { PriceType } from '../domain/catalog.types.js';
import {
  CatalogInvalidError,
  OfferNotFoundError,
  PriceNotFoundError,
  RevisionNotFoundError,
} from '../domain/errors.js';
import type { OfferRevision } from '../domain/offer-revision.js';
import type { Offer } from '../domain/offer.js';
import type { Price } from '../domain/price.js';
import type { OfferRepository, OfferRevisionRepository, PriceRepository } from './catalog.types.js';

// An offer that can be sold now: active, at one of its active prices of the expected type,
// with its current revision.
export async function sellableOffer(
  repositories: {
    offers: Pick<OfferRepository, 'findByKey'>;
    revisions: Pick<OfferRevisionRepository, 'findByNumber'>;
    prices: Pick<PriceRepository, 'findById'>;
  },
  input: { offerKey: string; priceId: string; priceType: PriceType },
): Promise<{ offer: Offer; revision: OfferRevision; price: Price }> {
  const offer = await repositories.offers.findByKey(input.offerKey);
  if (!offer) {
    throw new OfferNotFoundError();
  }
  if (!offer.active) {
    throw new CatalogInvalidError('This offer is no longer offered');
  }
  const price = await repositories.prices.findById(input.priceId);
  if (!price || price.offerId !== offer.id) {
    throw new PriceNotFoundError();
  }
  if (!price.active || price.type !== input.priceType) {
    throw new CatalogInvalidError(
      `An active ${input.priceType.replace('_', '-')} price of this offer is required`,
    );
  }
  const revision = await repositories.revisions.findByNumber(offer.id, offer.currentRevision);
  if (!revision) {
    throw new RevisionNotFoundError();
  }
  return { offer, revision, price };
}
