import type { CatalogPrice } from '~/console.types';

// A price's amount in its currency: the catalog stores minor units, as many as the currency has
// (none for JPY, two for EUR).
export function formatAmount(price: CatalogPrice, locale: string): string {
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency: price.currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(price.amount / 10 ** digits);
}

// One time first, then monthly, then yearly.
export const cadenceRank = (price: CatalogPrice) =>
  price.interval === 'year' ? 2 : price.interval ? 1 : 0;

// The order rows are listed in: by offer, then market (default first), then the shorter interval.
export function comparePrices(
  a: { offerName: string; price: CatalogPrice },
  b: { offerName: string; price: CatalogPrice },
): number {
  return (
    a.offerName.localeCompare(b.offerName) ||
    (a.price.market ?? '').localeCompare(b.price.market ?? '') ||
    cadenceRank(a.price) - cadenceRank(b.price)
  );
}
