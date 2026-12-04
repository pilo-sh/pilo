import {
  ALLOCATION_AMOUNT_MAX,
  CREDITS_UNIT,
  CURRENCY_PATTERN,
  DESCRIPTION_MAX_LENGTH,
  ENTITLEMENT_KEY_PATTERN,
  EXPIRATION_DAYS_MAX,
  GROUP_KEY_PATTERN,
  HIGHLIGHT_MAX_LENGTH,
  INTERVAL_COUNT_MAX,
  LIMIT_MAX,
  MARKET_KEY_PATTERN,
  MAX_ALLOCATIONS_PER_REVISION,
  MAX_ENTITLEMENTS_PER_REVISION,
  MAX_HIGHLIGHTS,
  METADATA_KEY_PATTERN,
  METADATA_MAX_PAIRS,
  METADATA_VALUE_MAX_LENGTH,
  METER_KEY_PATTERN,
  METER_UNIT_PREFIX,
  PRODUCT_KEY_PATTERN,
  PRODUCT_NAME_MAX_LENGTH,
  PRICE_AMOUNT_MAX,
  SHORT_DESCRIPTION_MAX_LENGTH,
  TRANSLATION_NAME_MAX_LENGTH,
  TRIAL_DAYS_MAX,
  UNLIMITED,
} from './catalog.constants';
import { activeTwin } from './catalog.rules';
import type {
  AllocationRow,
  CatalogMarket,
  CatalogProduct,
  CatalogPrice,
  CatalogRevision,
  CatalogTranslation,
  EntitlementRow,
  EntitlementType,
  GrantsForm,
  Metadata,
  MetadataRow,
  ProductForm,
  ProductInput,
  PriceForm,
  PriceInput,
  RevisionInput,
  TranslationForm,
  TranslationInput,
} from './catalog.types';

// The catalog's sheets: what they start from, what the API would refuse (by field, to mark them),
// and the body they send.

export function emptyProductForm(): ProductForm {
  return {
    key: '',
    name: '',
    kind: 'plan',
    group: '',
    visibility: 'PUBLIC',
    metadata: [],
    entitlements: [],
    allocations: [],
  };
}

export function emptyEntitlement(): EntitlementRow {
  return { key: '', type: 'limit', mode: 'SET', value: '' };
}

export function emptyAllocation(): AllocationRow {
  return {
    unit: CREDITS_UNIT,
    amount: '',
    cadence: 'month',
    expiration: 'end_of_period',
    days: '',
  };
}

// A whole number typed in a field, between its bounds; NaN otherwise.
function whole(value: string, min: number, max: number): number {
  const number = /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN;
  return number >= min && number <= max ? number : Number.NaN;
}

export function isMeterUnit(unit: string): boolean {
  return (
    unit.startsWith(METER_UNIT_PREFIX) &&
    METER_KEY_PATTERN.test(unit.slice(METER_UNIT_PREFIX.length))
  );
}

export function isCredits(unit: string): boolean {
  return unit.trim() === CREDITS_UNIT;
}

function validName(name: string, max: number): boolean {
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed.length <= max;
}

// The type each entitlement key already has in the catalog: a key keeps its type.
export function knownEntitlementTypes(
  products: readonly CatalogProduct[],
): Map<string, EntitlementType> {
  return new Map(
    products.flatMap((product) =>
      product.revisions.flatMap((revision) =>
        revision.entitlements.map((grant) => [grant.key, grant.type] as const),
      ),
    ),
  );
}

function entitlementProblem(row: EntitlementRow, known: Map<string, EntitlementType>): boolean {
  const key = row.key.trim();
  if (!ENTITLEMENT_KEY_PATTERN.test(key) || (known.has(key) && known.get(key) !== row.type)) {
    return true;
  }
  if (row.type === 'boolean' || row.mode === 'UNLIMITED') return false;
  return Number.isNaN(whole(row.value, row.mode === 'SET' ? 0 : 1, LIMIT_MAX));
}

function allocationProblem(row: AllocationRow): boolean {
  const unit = row.unit.trim();
  if (
    (!isCredits(unit) && !isMeterUnit(unit)) ||
    Number.isNaN(whole(row.amount, 1, ALLOCATION_AMOUNT_MAX))
  ) {
    return true;
  }
  if (!isCredits(unit)) return row.cadence === 'once';
  if (row.expiration === 'end_of_period' && row.cadence === 'once') return true;
  return row.expiration === 'after' && Number.isNaN(whole(row.days, 1, EXPIRATION_DAYS_MAX));
}

// What the API would refuse of a revision's grants (libs/domains/catalog, product-revision.ts), by
// row: `entitlement-<i>`, `allocation-<i>`, or `grants` when there are too many.
export function grantProblems(form: GrantsForm, known: Map<string, EntitlementType>): string[] {
  const keys = form.entitlements.map((row) => row.key.trim());
  const units = form.allocations.map((row) => `${row.unit.trim()}:${row.cadence}`);
  return [
    ...form.entitlements.flatMap((row, index) =>
      entitlementProblem(row, known) || keys.indexOf(keys[index]!) !== index
        ? [`entitlement-${index}`]
        : [],
    ),
    ...form.allocations.flatMap((row, index) =>
      allocationProblem(row) || units.indexOf(units[index]!) !== index
        ? [`allocation-${index}`]
        : [],
    ),
    ...(form.entitlements.length > MAX_ENTITLEMENTS_PER_REVISION ||
    form.allocations.length > MAX_ALLOCATIONS_PER_REVISION
      ? ['grants']
      : []),
  ];
}

// What the API would refuse of a new product (libs/domains/catalog, product.ts), by field.
export function productProblems(form: ProductForm, known: Map<string, EntitlementType>): string[] {
  return [
    ...(PRODUCT_KEY_PATTERN.test(form.key.trim()) ? [] : ['key']),
    ...(validName(form.name, PRODUCT_NAME_MAX_LENGTH) ? [] : ['name']),
    ...metadataProblems(form.metadata),
    ...grantProblems(form, known),
  ];
}

export function isGrantProblem(field: string): boolean {
  return field.startsWith('entitlement-') || field.startsWith('allocation-') || field === 'grants';
}

export function grantsInput(form: GrantsForm): RevisionInput {
  return {
    entitlements: form.entitlements.map((row) => {
      const key = row.key.trim();
      if (row.type === 'boolean') {
        return { key, type: row.type, mode: 'SET', value: row.value === 'true' };
      }
      return row.mode === 'UNLIMITED'
        ? { key, type: row.type, mode: 'SET', value: UNLIMITED }
        : { key, type: row.type, mode: row.mode, value: Number(row.value.trim()) };
    }),
    allocations: form.allocations.map((row) => {
      const credits = isCredits(row.unit);
      return {
        unit: row.unit.trim(),
        amount: Number(row.amount.trim()),
        cadence: row.cadence,
        expiration: credits ? row.expiration : null,
        expirationDays: credits && row.expiration === 'after' ? Number(row.days.trim()) : null,
      };
    }),
  };
}

export function productInput(form: ProductForm): ProductInput {
  return {
    key: form.key.trim(),
    name: form.name.trim(),
    kind: form.kind,
    groupKey: form.group || null,
    visibility: form.visibility,
    metadata: metadataRecord(form.metadata),
    ...grantsInput(form),
  };
}

// A revision's grants as rows to edit: what the next revision starts from.
export function grantsForm(revision: CatalogRevision | undefined): GrantsForm {
  if (!revision) return { entitlements: [], allocations: [] };
  return {
    entitlements: revision.entitlements.map((grant) => ({
      key: grant.key,
      type: grant.type,
      mode: grant.value === UNLIMITED ? 'UNLIMITED' : grant.mode,
      value:
        typeof grant.value === 'boolean' || grant.value === UNLIMITED
          ? String(grant.value === true)
          : String(grant.value),
    })),
    allocations: revision.allocations.map((grant) => ({
      unit: grant.unit,
      amount: String(grant.amount),
      cadence: grant.cadence,
      expiration: grant.expiration ?? 'end_of_period',
      days: grant.expirationDays === null ? '' : String(grant.expirationDays),
    })),
  };
}

// How many minor units a currency has (two for EUR, none for JPY); two when the browser does
// not know it.
export function currencyDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

// The amount typed (« 24.00 », « 24,5 », « 24 ») in minor units; NaN when it is not one.
export function minorAmount(typed: string, currency: string): number {
  const digits = currencyDigits(currency);
  const match = /^(\d+)(?:[.,](\d*))?$/.exec(typed.trim());
  if (!match || (match[2]?.length ?? 0) > digits) return Number.NaN;
  const minor = Number(match[1]) * 10 ** digits + Number((match[2] ?? '').padEnd(digits, '0') || 0);
  return minor <= PRICE_AMOUNT_MAX ? minor : Number.NaN;
}

export function emptyPriceForm(product: CatalogProduct): PriceForm {
  return {
    market: '',
    type: 'recurring',
    amount: '',
    currency: product.prices.find((price) => price.market === null)?.currency ?? '',
    intervalCount: '1',
    interval: 'month',
    trialDays: '',
    metadata: [],
  };
}

// The currency a price is in: its market's, or the one typed for a default price.
export function formCurrency(form: PriceForm, markets: readonly CatalogMarket[]): string {
  const market = markets.find((one) => one.key === form.market);
  return (market?.currency ?? form.currency).trim().toUpperCase();
}

export function priceInput(form: PriceForm, markets: readonly CatalogMarket[]): PriceInput {
  const currency = formCurrency(form, markets);
  const recurring = form.type === 'recurring';
  return {
    marketKey: form.market || null,
    type: form.type,
    amount: minorAmount(form.amount, currency),
    currency,
    interval: recurring ? form.interval : null,
    intervalCount: recurring ? Number(form.intervalCount.trim()) : 1,
    ...(recurring && form.trialDays.trim() ? { trialDays: Number(form.trialDays.trim()) } : {}),
    metadata: metadataRecord(form.metadata),
  };
}

// What the API would refuse (libs/domains/catalog, price.ts), by field.
export function priceProblems(input: PriceInput): string[] {
  return [
    ...(Number.isNaN(input.amount) ? ['amount'] : []),
    ...(CURRENCY_PATTERN.test(input.currency) ? [] : ['currency']),
    ...(Number.isInteger(input.intervalCount) &&
    input.intervalCount >= 1 &&
    input.intervalCount <= INTERVAL_COUNT_MAX
      ? []
      : ['intervalCount']),
    ...(input.trialDays === undefined || validTrialDays(input.trialDays) ? [] : ['trialDays']),
  ];
}

// A trial as typed: '' for none, else the days.
export function trialDaysValue(text: string): number | null {
  return text.trim() ? Number(text.trim()) : null;
}

export function validTrialDays(days: number | null): boolean {
  return days === null || (Number.isInteger(days) && days >= 1 && days <= TRIAL_DAYS_MAX);
}

// The active price the new one would sit beside (same market and cadence): the API refuses it
// until that one is withdrawn.
export function cadenceTaken(product: CatalogProduct, input: PriceInput): CatalogPrice | undefined {
  return activeTwin(product, {
    market: input.marketKey,
    type: input.type,
    amount: input.amount,
    currency: input.currency,
    interval: input.interval,
    intervalCount: input.intervalCount,
  });
}

export function translationForm(
  stored: CatalogTranslation | undefined,
  fallback: string,
): TranslationForm {
  return {
    name: stored?.name ?? fallback,
    shortDescription: stored?.shortDescription ?? '',
    description: stored?.description ?? '',
    highlights: stored?.highlights.join('\n') ?? '',
  };
}

export function translationInput(form: TranslationForm): TranslationInput {
  return {
    name: form.name.trim(),
    shortDescription: form.shortDescription.trim() || null,
    description: form.description.trim() || null,
    highlights: form.highlights
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  };
}

// What the API would refuse (libs/domains/catalog, product-translation.ts), by field.
export function translationProblems(input: TranslationInput): string[] {
  return [
    ...(input.name && input.name.length <= TRANSLATION_NAME_MAX_LENGTH ? [] : ['name']),
    ...((input.shortDescription?.length ?? 0) <= SHORT_DESCRIPTION_MAX_LENGTH
      ? []
      : ['shortDescription']),
    ...((input.description?.length ?? 0) <= DESCRIPTION_MAX_LENGTH ? [] : ['description']),
    ...(input.highlights.length <= MAX_HIGHLIGHTS &&
    input.highlights.every((line) => line.length <= HIGHLIGHT_MAX_LENGTH)
      ? []
      : ['highlights']),
  ];
}

// A group: its key (a new one only) and its name.
export function groupProblems(key: string | undefined, name: string): string[] {
  return [
    ...(key === undefined || GROUP_KEY_PATTERN.test(key.trim()) ? [] : ['key']),
    ...(validName(name, PRODUCT_NAME_MAX_LENGTH) ? [] : ['name']),
  ];
}

// A market: its key and currency (a new one only), its name, the codes that are no country.
export function marketProblems(
  form: { key?: string; currency?: string; name: string },
  unknownCountries: readonly string[],
): string[] {
  return [
    ...(form.key === undefined || MARKET_KEY_PATTERN.test(form.key.trim()) ? [] : ['key']),
    ...(validName(form.name, PRODUCT_NAME_MAX_LENGTH) ? [] : ['name']),
    ...(unknownCountries.length ? ['countries'] : []),
    ...(form.currency === undefined || CURRENCY_PATTERN.test(form.currency.trim().toUpperCase())
      ? []
      : ['currency']),
  ];
}

export function productNameProblem(name: string): boolean {
  return !validName(name, PRODUCT_NAME_MAX_LENGTH);
}

// Metadata as rows to edit, in key order.
export function metadataRows(metadata: Metadata | undefined): MetadataRow[] {
  return Object.entries(metadata ?? {})
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => ({ key, value }));
}

// The rows as the API takes them; a row with neither key nor value is dropped.
export function metadataRecord(rows: readonly MetadataRow[]): Metadata {
  return Object.fromEntries(
    rows.filter((row) => row.key.trim() || row.value).map((row) => [row.key.trim(), row.value]),
  );
}

// What the API would refuse: a malformed or repeated key (`metadata-<i>`), a value too long, too
// many pairs (`metadata`).
export function metadataProblems(rows: readonly MetadataRow[]): string[] {
  const seen = new Set<string>();
  const problems: string[] = [];
  rows.forEach((row, index) => {
    const key = row.key.trim();
    if (!key && !row.value) return;
    if (
      !METADATA_KEY_PATTERN.test(key) ||
      seen.has(key) ||
      row.value.length > METADATA_VALUE_MAX_LENGTH
    ) {
      problems.push(`metadata-${index}`);
    }
    seen.add(key);
  });
  if (Object.keys(metadataRecord(rows)).length > METADATA_MAX_PAIRS) problems.push('metadata');
  return problems;
}

export function isMetadataProblem(field: string): boolean {
  return field === 'metadata' || field.startsWith('metadata-');
}

export function sameMetadata(a: Metadata, b: Metadata): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}
