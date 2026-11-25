import { COUNTRY_PATTERN, UNKNOWN_REGION } from '~/console.constants';
import type { CatalogMarket, CatalogPrice, CountryClash, CoveragePrice } from '~/console.types';

// The countries typed (« gb, IE fr ») as ISO 3166-1 alpha-2 codes, upper case, once each.
export function parseCountries(typed: string): string[] {
  return [
    ...new Set(
      typed
        .split(/[\s,;]+/)
        .map((code) => code.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
}

// A code is a country when it has the form and the browser knows its name (« ZZ », the unknown
// region, is no country).
export function isCountry(code: string, locale: string): boolean {
  if (!COUNTRY_PATTERN.test(code) || code === UNKNOWN_REGION) {
    return false;
  }
  try {
    return (
      new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' }).of(code) !== undefined
    );
  } catch {
    return true;
  }
}

export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

// The countries an active market would share with another active one: a country belongs to one
// active market at most (libs/domains/catalog, market-countries.ts).
export function countryClashes(
  countries: readonly string[],
  markets: readonly CatalogMarket[],
  self?: string,
): CountryClash[] {
  return countries.flatMap((country) => {
    const market = markets.find(
      (one) => one.active && one.key !== self && one.countries.includes(country),
    );
    return market ? [{ country, market }] : [];
  });
}

// A price's cadence: its type, interval and interval count.
const cadence = (price: CatalogPrice) => `${price.type}:${price.interval}:${price.intervalCount}`;
const byCadence = (a: CoveragePrice, b: CoveragePrice) =>
  cadenceRank(a.price) - cadenceRank(b.price) || a.price.intervalCount - b.price.intervalCount;

// The prices an offer sells at, as the catalog resolves them (libs/domains/catalog, pricing.ts):
// per cadence, the market's active price, else the active default price when its currency is the
// market's, else none. Without a market, the default prices.
export function coveragePrices(
  prices: readonly CatalogPrice[],
  market?: Pick<CatalogMarket, 'key' | 'currency'>,
): CoveragePrice[] {
  const active = prices.filter((price) => price.active);
  return [...new Set(active.map(cadence))]
    .flatMap((one) => {
      const ofCadence = active.filter((price) => cadence(price) === one);
      const fallback = ofCadence.find((price) => price.market === null);
      if (!market) {
        return fallback ? [{ price: fallback, fallback: false }] : [];
      }
      const own = ofCadence.find((price) => price.market === market.key);
      if (own) {
        return [{ price: own, fallback: false }];
      }
      return fallback?.currency === market.currency ? [{ price: fallback, fallback: true }] : [];
    })
    .toSorted(byCadence);
}
