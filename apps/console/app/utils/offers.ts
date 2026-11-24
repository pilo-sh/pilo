import { ALL_GROUPS } from '~/console.constants';
import type {
  CatalogLocales,
  CatalogMarketSummary,
  CatalogOffer,
  CatalogPrice,
  CatalogRevision,
  OfferFilters,
  PriceSection,
} from '~/console.types';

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

// An offer's prices by heading: the default ones first, then each market's, each one active
// first, then by cadence.
export function priceSections(
  offer: CatalogOffer,
  markets: readonly CatalogMarketSummary[],
): PriceSection[] {
  const keys = [...new Set(offer.prices.map((price) => price.market))].toSorted((a, b) =>
    a === null ? -1 : b === null ? 1 : a.localeCompare(b),
  );
  return keys.map((key) => ({
    market: key === null ? null : (markets.find((one) => one.key === key) ?? { key, name: key }),
    prices: offer.prices
      .filter((price) => price.market === key)
      .toSorted((a, b) => Number(b.active) - Number(a.active) || cadenceRank(a) - cadenceRank(b)),
  }));
}

// The active price a withdrawn one shares its market and cadence with: it is withdrawn first.
export function activeTwin(offer: CatalogOffer, price: CatalogPrice): CatalogPrice | undefined {
  return offer.prices.find(
    (other) =>
      other.active &&
      other.id !== price.id &&
      other.market === price.market &&
      other.type === price.type &&
      other.interval === price.interval &&
      other.intervalCount === price.intervalCount,
  );
}

// The languages an offer's revision shows: the catalog's, then any other it is translated into.
export function revisionLocales(revision: CatalogRevision, locales: CatalogLocales | undefined) {
  const catalog = locales ? [locales.defaultLocale, ...locales.supportedLocales] : [];
  return [...new Set([...catalog, ...revision.translations.map((one) => one.locale)])];
}
