import { COUNTRY_PATTERN, UNKNOWN_REGION } from '~/console.constants';
import type { CatalogMarket, CountryClash } from '~/console.types';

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
