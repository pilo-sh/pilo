// The catalog as the admin API answers it (libs/domains/catalog, catalog.schemas.ts), and the
// forms of the catalog's sheets.

// A list answer.
export interface Items<T> {
  items: T[];
}

// A price: amounts in the currency's minor units; no market for a default price.
export type PriceType = 'recurring' | 'one_time';
export type PriceInterval = 'month' | 'year';
export interface CatalogPrice {
  id: string;
  market: string | null;
  type: PriceType;
  amount: number;
  currency: string;
  interval: PriceInterval | null;
  intervalCount: number;
  active: boolean;
  // Your own key-value pairs; the admin catalog returns them, other reads may not.
  metadata?: Metadata;
  // Free trial length for new subscribers (recurring prices), null for none.
  trialDays?: number | null;
  createdAt?: string;
}

// Key-value pairs of the instance's own (an icon key, a CMS id…), returned as is with the catalog.
export type Metadata = Record<string, string>;
// One pair as typed; a row left empty is dropped.
export interface MetadataRow {
  key: string;
  value: string;
}

// What a revision grants (libs/domains/catalog, product-revision.ts): an entitlement is a boolean
// or a limit; a limit is set, unlimited or increased. An allocation grants credits or a meter's
// quantity on a cadence; credits expire at the end of the period, never, or after some days.
export type EntitlementType = 'boolean' | 'limit';
export type EntitlementMode = 'SET' | 'INCREMENT';
export type EntitlementChoice = EntitlementMode | 'UNLIMITED';
export type EntitlementValue = boolean | number | 'unlimited';
export type AllocationCadence = 'once' | 'week' | 'month' | 'year';
export type AllocationExpiration = 'end_of_period' | 'never' | 'after';
export interface CatalogEntitlement {
  key: string;
  type: EntitlementType;
  mode: EntitlementMode;
  value: EntitlementValue;
}
export interface CatalogAllocation {
  unit: string;
  amount: number;
  cadence: AllocationCadence;
  expiration: AllocationExpiration | null;
  expirationDays: number | null;
}

// How a revision is described in a language.
export interface CatalogTranslation {
  locale: string;
  name: string;
  shortDescription: string | null;
  description: string | null;
  highlights: string[];
  updatedAt: string;
}

export interface CatalogRevision {
  number: number;
  translations: CatalogTranslation[];
  entitlements: CatalogEntitlement[];
  allocations: CatalogAllocation[];
  createdAt: string;
}

export type ProductKind = 'plan' | 'add_on' | 'service';
// PRIVATE: left out of the runtime catalog list and sold only through a checkout link.
export type ProductVisibility = 'PUBLIC' | 'PRIVATE';
export interface CatalogProduct {
  id: string;
  key: string;
  name: string;
  kind: ProductKind;
  group: string | null;
  active: boolean;
  visibility: ProductVisibility;
  metadata: Metadata;
  currentRevision: number;
  revisions: CatalogRevision[];
  prices: CatalogPrice[];
  createdAt: string;
  updatedAt?: string;
}

// Who holds a product (/customers): live subscriptions and completed purchases, all organizations
// together, by revision and by price, zeros included. `scheduledSubscriptions`: live subscriptions
// whose scheduled change moves them to that revision. `quantity`: seats or packs summed.
export interface RevisionCustomers {
  revision: number;
  current: boolean;
  subscriptions: number;
  purchases: number;
  organizations: number;
  scheduledSubscriptions: number;
}
export interface PriceCustomers {
  priceId: string;
  subscriptions: number;
  purchases: number;
  quantity: number;
}
export interface ProductCustomers {
  product: string;
  organizations: number;
  revisions: RevisionCustomers[];
  prices: PriceCustomers[];
}

// SINGLE: one active product of the group per organization; MULTIPLE: any.
export type GroupSelection = 'SINGLE' | 'MULTIPLE';
export interface DefaultProduct {
  productKey: string;
  priceId: string;
}
export interface CatalogGroup {
  key: string;
  name: string;
  selection: GroupSelection;
  // SINGLE groups: given to organizations with nothing active in the group.
  defaultProduct: DefaultProduct | null;
  createdAt?: string;
  updatedAt?: string;
}

// Countries sharing a currency and their own prices.
export interface CatalogMarket {
  key: string;
  name: string;
  countries: string[];
  currency: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

// When a change of product takes effect.
export type ChangeTiming = 'IMMEDIATE' | 'NEXT_PERIOD';
export interface CatalogSettings {
  primaryGroupKey: string | null;
  defaultLocale: string;
  supportedLocales: string[];
  upgradeTiming: ChangeTiming;
  downgradeTiming: ChangeTiming;
  updatedAt: string | null;
}
// What PUT /settings changes; fields left out keep their value.
export type CatalogSettingsInput = Partial<Omit<CatalogSettings, 'updatedAt'>>;

// A catalog price linked to the payment provider's price (GET /v1/admin/billing/prices).
export interface PriceMapping {
  catalogPriceId: string;
  providerConfigurationId: string;
  externalPriceId: string;
  createdAt: string;
}

// Moving customers between revisions: now or at the end of each period.
export type MigrationTiming = 'IMMEDIATE' | 'NEXT_PERIOD';
export interface MigrationResult {
  subscriptions: number;
  purchases: number;
}
export interface MigrationInput {
  to: number;
  fromRevisions: number[];
  effective: MigrationTiming;
}

// What a migration would do, nothing written (/migrate/preview): what changes from each earlier
// revision (null on the side without it), the exact counts, and who moves (at most 1 000, oldest
// first; `truncated` beyond). `replacesScheduledChange`: it would overwrite a change already
// scheduled on that subscription.
export interface EntitlementChange {
  key: string;
  from: CatalogEntitlement | null;
  to: CatalogEntitlement | null;
}
export interface AllocationChange {
  unit: string;
  cadence: AllocationCadence;
  from: CatalogAllocation | null;
  to: CatalogAllocation | null;
}
export interface RevisionDifference {
  fromRevision: number;
  entitlements: EntitlementChange[];
  allocations: AllocationChange[];
}
export interface MigrationMove {
  kind: 'subscription' | 'purchase';
  id: string;
  // logoUrl (ADR-026): an https address, or a path of this API (same origin as the console).
  organization: { id: string; name: string; ownerEmail: string; logoUrl: string | null };
  fromRevision: number;
  priceId: string;
  quantity: number;
  effectiveAt: string;
  replacesScheduledChange: boolean;
}
export interface MigrationPreview extends MigrationResult {
  toRevision: number;
  effective: MigrationTiming;
  differences: RevisionDifference[];
  moves: MigrationMove[];
  truncated: boolean;
}

// The products list's filters.
export type ProductStatusFilter = 'all' | 'active' | 'inactive';
// How many products each status card of the list counts.
export type ProductStatusCounts = Record<ProductStatusFilter, number>;
// A product's price in the list's Pricing column: none active, the one active, or how many.
export type ProductPricing =
  | { kind: 'none' }
  | { kind: 'one'; price: CatalogPrice }
  | { kind: 'many'; count: number };
// A selectable card of a status strip: its value, label and count.
export interface StatusCardItem<Value extends string> {
  value: Value;
  label: string;
  count: number;
}
export interface ProductFilters {
  search: string;
  kind: ProductKind | 'all';
  group: string;
  status: ProductStatusFilter;
}

// An entitlement row as typed: a limit's number, or a boolean's 'true' / 'false'.
export interface EntitlementRow {
  key: string;
  type: EntitlementType;
  mode: EntitlementChoice;
  value: string;
}
// An allocation row as typed; the expiration is for credits only.
export interface AllocationRow {
  unit: string;
  amount: string;
  cadence: AllocationCadence;
  expiration: AllocationExpiration;
  days: string;
}
export interface GrantsForm {
  entitlements: EntitlementRow[];
  allocations: AllocationRow[];
}
export interface ProductForm extends GrantsForm {
  key: string;
  name: string;
  kind: ProductKind;
  group: string;
  visibility: ProductVisibility;
  metadata: MetadataRow[];
}

// What a revision gives, as the API takes it.
export interface RevisionInput {
  entitlements: CatalogEntitlement[];
  allocations: CatalogAllocation[];
}
export interface ProductInput extends RevisionInput {
  key: string;
  name: string;
  kind: ProductKind;
  groupKey: string | null;
  visibility: ProductVisibility;
  metadata: Metadata;
}
export interface ProductEditInput {
  name?: string;
  groupKey?: string | null;
  active?: boolean;
  visibility?: ProductVisibility;
  metadata?: Metadata;
}
// A published revision, and how many of the copied translations failed.
export interface PublishedRevision {
  revision: CatalogRevision;
  notCopied: number;
}

// The Add a price sheet as typed: the amount in major units, '' for the default market.
export interface PriceForm {
  market: string;
  type: PriceType;
  amount: string;
  currency: string;
  intervalCount: string;
  interval: PriceInterval;
  // Days as typed, '' for no trial.
  trialDays: string;
  metadata: MetadataRow[];
}
export interface PriceInput {
  marketKey: string | null;
  type: PriceType;
  amount: number;
  currency: string;
  interval: PriceInterval | null;
  intervalCount: number;
  // Recurring prices only: left out for none.
  trialDays?: number;
  metadata: Metadata;
}
// What changes on a price: its trial (null removes it) and its metadata.
export interface PriceEditInput {
  trialDays?: number | null;
  metadata?: Metadata;
}
// A product's prices under one heading: the default ones (no market) or one market's.
export interface PriceSection {
  key: string | null;
  market: CatalogMarket | { key: string; name: string } | null;
  prices: CatalogPrice[];
}

// A translation as typed: the highlights one per line.
export interface TranslationForm {
  name: string;
  shortDescription: string;
  description: string;
  highlights: string;
}
// A language of a revision's translations tab, translated or not yet.
export interface TranslationRow {
  code: string;
  translation: CatalogTranslation | undefined;
}
export interface TranslationInput {
  name: string;
  shortDescription: string | null;
  description: string | null;
  highlights: string[];
}

export interface GroupInput {
  key: string;
  name: string;
  selection: GroupSelection;
}
export interface GroupEditInput {
  name?: string;
  defaultProduct?: DefaultProduct | null;
}
// A price a one-at-a-time group's default product may be.
export interface DefaultProductChoice {
  value: string;
  productKey: string;
  priceId: string;
  productName: string;
  price: CatalogPrice;
}

export interface MarketInput {
  key: string;
  name: string;
  countries: string[];
  currency: string;
}
export interface MarketEditInput {
  name?: string;
  countries?: string[];
  active?: boolean;
}
// A country already in another active market.
export interface CountryClash {
  country: string;
  market: CatalogMarket;
}
// A price in a coverage cell: the market's own, or the default one it falls back to.
export interface CoveragePrice {
  price: CatalogPrice;
  fallback: boolean;
}

// The product page's tabs, and the sheet a route opens over it.
export type ProductTab = 'revisions' | 'prices' | 'translations';
export type ProductSheetName = 'edit' | 'price' | 'revision' | 'translation';
// The markets page's tabs.
export type MarketsTab = 'markets' | 'coverage';
// A list page's sheet: creating, or changing the record of the address.
export type ListSheet = 'new' | 'edit';

// One choice of a country or currency picker: its ISO code and its name in the console's language.
export interface CodeOption {
  code: string;
  name: string;
}
