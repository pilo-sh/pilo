import {
  ALL_GROUPS,
  ALL_KINDS,
  COUNTRY_PATTERN,
  LOCALE_PATTERN,
  MAX_SUPPORTED_LOCALES,
  NOT_COUNTRIES,
  UNKNOWN_REGION,
} from './catalog.constants';
import type {
  CodeOption,
  CatalogGroup,
  CatalogMarket,
  CatalogOffer,
  CatalogPrice,
  CatalogRevision,
  CatalogSettings,
  CountryClash,
  CoveragePrice,
  DefaultOfferChoice,
  OfferFilters,
  OfferPricing,
  OfferStatusCounts,
  PriceSection,
} from './catalog.types';

// The catalog's rules, as the console applies them before asking the API (which decides anyway).

export function currentRevisionOf(offer: CatalogOffer): CatalogRevision | undefined {
  return offer.revisions.find((one) => one.number === offer.currentRevision);
}

// The languages an offer's current revision is translated into.
export function offerLocales(offer: CatalogOffer): string[] {
  return (currentRevisionOf(offer)?.translations ?? []).map((one) => one.locale);
}

export function activePriceCount(offer: CatalogOffer): number {
  return offer.prices.filter((price) => price.active).length;
}

// The offers' Pricing column: the one active price, or how many there are.
export function offerPricing(offer: CatalogOffer): OfferPricing {
  const active = offer.prices.filter((price) => price.active);
  const [only] = active;
  if (!only) return { kind: 'none' };
  return active.length === 1
    ? { kind: 'one', price: only }
    : { kind: 'many', count: active.length };
}

// The status strip's counts: every offer, the active ones, the others.
export function offerStatusCounts(offers: readonly CatalogOffer[]): OfferStatusCounts {
  const active = offers.filter((offer) => offer.active).length;
  return { all: offers.length, active, inactive: offers.length - active };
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
      (filters.kind === ALL_KINDS || offer.kind === filters.kind) &&
      (filters.group === ALL_GROUPS || (offer.group ?? '') === filters.group) &&
      (filters.status === 'all' || offer.active === (filters.status === 'active')),
  );
}

// One time first, then monthly, then yearly.
export function cadenceRank(price: CatalogPrice): number {
  return price.interval === 'year' ? 2 : price.interval ? 1 : 0;
}

// An offer's prices by heading: the default ones first, then each market's, each one active
// first, then by cadence.
export function priceSections(
  offer: CatalogOffer,
  markets: readonly CatalogMarket[],
): PriceSection[] {
  const keys = [...new Set(offer.prices.map((price) => price.market))].toSorted((a, b) =>
    a === null ? -1 : b === null ? 1 : a.localeCompare(b),
  );
  return keys.map((key) => ({
    key,
    market: key === null ? null : (markets.find((one) => one.key === key) ?? { key, name: key }),
    prices: offer.prices
      .filter((price) => price.market === key)
      .toSorted((a, b) => Number(b.active) - Number(a.active) || cadenceRank(a) - cadenceRank(b)),
  }));
}

function sameCadence(a: CatalogPrice, b: Omit<CatalogPrice, 'id' | 'active'>): boolean {
  return (
    a.market === b.market &&
    a.type === b.type &&
    a.interval === b.interval &&
    a.intervalCount === b.intervalCount
  );
}

// The active price another one shares its market and cadence with: it is withdrawn first.
export function activeTwin(
  offer: CatalogOffer,
  price: Omit<CatalogPrice, 'id' | 'active'> & { id?: string },
): CatalogPrice | undefined {
  return offer.prices.find(
    (other) => other.active && other.id !== price.id && sameCadence(other, price),
  );
}

// The languages a revision shows: the catalog's, then any other it is translated into.
export function revisionLocales(
  revision: CatalogRevision,
  settings: Pick<CatalogSettings, 'defaultLocale' | 'supportedLocales'> | undefined,
): string[] {
  const catalog = settings ? [settings.defaultLocale, ...settings.supportedLocales] : [];
  return [...new Set([...catalog, ...revision.translations.map((one) => one.locale)])];
}

// Revisions, the latest first.
export function revisionsByNumber(offer: CatalogOffer): CatalogRevision[] {
  return offer.revisions.toSorted((a, b) => b.number - a.number);
}

export function nextRevisionNumber(offer: CatalogOffer): number {
  return Math.max(0, ...offer.revisions.map((revision) => revision.number)) + 1;
}

export function groupOffers(offers: readonly CatalogOffer[], key: string): CatalogOffer[] {
  return offers.filter((offer) => offer.group === key);
}

function choiceOf(offer: CatalogOffer, price: CatalogPrice): DefaultOfferChoice {
  return {
    value: `${offer.key}:${price.id}`,
    offerKey: offer.key,
    priceId: price.id,
    offerName: offer.name,
    price,
  };
}

// The prices a one-at-a-time group's default offer may be: a recurring price of an offer of the
// group (the active ones; the current default too, even withdrawn).
export function defaultOfferChoices(
  offers: readonly CatalogOffer[],
  group: CatalogGroup,
): DefaultOfferChoice[] {
  return groupOffers(offers, group.key).flatMap((offer) =>
    offer.prices
      .filter(
        (price) =>
          price.type === 'recurring' && (price.active || price.id === group.defaultOffer?.priceId),
      )
      .map((price) => choiceOf(offer, price)),
  );
}

// The group's default offer, as listed: its offer and price.
export function defaultOfferOf(
  offers: readonly CatalogOffer[],
  group: CatalogGroup,
): DefaultOfferChoice | undefined {
  const chosen = group.defaultOffer;
  if (!chosen) return undefined;
  const offer = offers.find((one) => one.key === chosen.offerKey);
  const price = offer?.prices.find((one) => one.id === chosen.priceId);
  return offer && price ? choiceOf(offer, price) : undefined;
}

export function defaultOfferValue(group: CatalogGroup): string {
  return group.defaultOffer ? `${group.defaultOffer.offerKey}:${group.defaultOffer.priceId}` : '';
}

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
  if (!COUNTRY_PATTERN.test(code) || code === UNKNOWN_REGION) return false;
  try {
    return (
      new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' }).of(code) !== undefined
    );
  } catch {
    return true;
  }
}

// What is typed, as country codes the browser knows and codes it does not.
export function splitCountries(
  typed: string,
  locale: string,
): { known: string[]; unknown: string[] } {
  const codes = parseCountries(typed);
  return {
    known: codes.filter((code) => isCountry(code, locale)),
    unknown: codes.filter((code) => !isCountry(code, locale)),
  };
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

function cadenceOf(price: CatalogPrice): string {
  return `${price.type}:${price.interval}:${price.intervalCount}`;
}

// The prices an offer sells at, as the catalog resolves them (libs/domains/catalog, pricing.ts):
// per cadence, the market's active price, else the active default price when its currency is the
// market's, else none. Without a market, the default prices.
export function coveragePrices(
  prices: readonly CatalogPrice[],
  market?: Pick<CatalogMarket, 'key' | 'currency'>,
): CoveragePrice[] {
  const active = prices.filter((price) => price.active);
  return [...new Set(active.map(cadenceOf))]
    .flatMap((cadence) => {
      const ofCadence = active.filter((price) => cadenceOf(price) === cadence);
      const fallback = ofCadence.find((price) => price.market === null);
      if (!market) return fallback ? [{ price: fallback, fallback: false }] : [];
      const own = ofCadence.find((price) => price.market === market.key);
      if (own) return [{ price: own, fallback: false }];
      return fallback?.currency === market.currency ? [{ price: fallback, fallback: true }] : [];
    })
    .toSorted(
      (a, b) =>
        cadenceRank(a.price) - cadenceRank(b.price) ||
        a.price.intervalCount - b.price.intervalCount,
    );
}

// The currencies the active default prices of some offers are in.
export function defaultCurrencies(offers: readonly CatalogOffer[]): string[] {
  return [
    ...new Set(
      offers.flatMap((offer) =>
        offer.prices.filter((price) => price.active && !price.market).map((one) => one.currency),
      ),
    ),
  ];
}

// A language typed (« fr », « FR-fr ») as the catalog writes it: « fr », « fr-FR ».
export function normalizeLocale(typed: string): string {
  const [language = '', region] = typed.trim().replace('_', '-').split('-');
  return region === undefined
    ? language.toLowerCase()
    : `${language.toLowerCase()}-${region.toUpperCase()}`;
}

export function isLocale(code: string): boolean {
  return LOCALE_PATTERN.test(code);
}

// What the API would refuse of the languages: a default that is no language, too many
// languages, or a default outside the supported ones when some are listed.
export function languageProblems(defaultLocale: string, supported: readonly string[]): string[] {
  return [
    ...(defaultLocale && isLocale(defaultLocale) ? [] : ['defaultLocale']),
    ...(supported.length > MAX_SUPPORTED_LOCALES ? ['supportedLocales'] : []),
    ...(supported.length && defaultLocale && !supported.includes(defaultLocale)
      ? ['defaultOutside']
      : []),
  ];
}

// Every country the browser can name (ISO 3166-1 alpha-2), by name in the console's language.
export function countryOptions(locale: string): CodeOption[] {
  const names = new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' });
  const options: CodeOption[] = [];
  for (let first = 65; first <= 90; first += 1) {
    for (let second = 65; second <= 90; second += 1) {
      const code = String.fromCharCode(first, second);
      if (code === UNKNOWN_REGION || NOT_COUNTRIES.has(code)) continue;
      const name = names.of(code);
      if (name && name !== code) options.push({ code, name });
    }
  }
  return options.toSorted((a, b) => a.name.localeCompare(b.name, locale));
}

// Every currency the browser knows (ISO 4217), by name in the console's language.
export function currencyOptions(locale: string): CodeOption[] {
  const names = new Intl.DisplayNames([locale], { type: 'currency', fallback: 'none' });
  return Intl.supportedValuesOf('currency')
    .map((code) => ({ code, name: names.of(code) ?? code }))
    .toSorted((a, b) => a.name.localeCompare(b.name, locale));
}

// Text without accents or case, to compare a query with a name.
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

// The options whose name or code holds the query, accents and case aside (« etats » finds
// « États-Unis », « usd » finds the dollar).
export function matchOptions(options: readonly CodeOption[], query: string): CodeOption[] {
  const wanted = fold(query.trim());
  if (!wanted) return [...options];
  return options
    .filter((one) => one.code.toLowerCase() === wanted || fold(one.name).includes(wanted))
    .toSorted(
      (a, b) => Number(b.code.toLowerCase() === wanted) - Number(a.code.toLowerCase() === wanted),
    );
}
