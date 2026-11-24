import { ALL_GROUPS } from '~/console.constants';
import type { CatalogOffer, OfferFilters } from '~/console.types';

// The languages an offer's current revision is translated into.
export function offerLocales(offer: CatalogOffer): string[] {
  const revision = offer.revisions.find((one) => one.number === offer.currentRevision);
  return (revision?.translations ?? []).map((translation) => translation.locale);
}

// The offers the filters keep: the search in the name or the key, then kind, group, status.
export function filterOffers(
  offers: readonly CatalogOffer[],
  filters: OfferFilters,
): CatalogOffer[] {
  const search = filters.search.trim().toLowerCase();
  return offers.filter(
    (offer) =>
      (!search ||
        offer.name.toLowerCase().includes(search) ||
        offer.key.toLowerCase().includes(search)) &&
      (filters.kind === 'all' || offer.kind === filters.kind) &&
      (filters.group === ALL_GROUPS || (offer.group ?? '') === filters.group) &&
      (filters.status === 'all' || offer.active === (filters.status === 'active')),
  );
}
