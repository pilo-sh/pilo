import { Package, PackagePlus, Wrench } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type {
  AllocationCadence,
  AllocationExpiration,
  ChangeTiming,
  EntitlementChoice,
  EntitlementType,
  GroupSelection,
  MigrationTiming,
  PriceInterval,
  PriceType,
  ProductFilters,
  ProductKind,
  ProductStatusFilter,
  ProductVisibility,
} from './catalog.types';

// The admin catalog's routes (libs/domains/catalog, catalog-admin.controller.ts and
// catalog-structure-admin.controller.ts).
export const CATALOG_API = {
  products: '/v1/admin/catalog/products',
  prices: '/v1/admin/catalog/prices',
  groups: '/v1/admin/catalog/groups',
  markets: '/v1/admin/catalog/markets',
  settings: '/v1/admin/catalog/settings',
  // The links between catalog prices and the payment provider's (libs/domains/billing).
  priceMappings: '/v1/admin/billing/prices',
} as const;

// The reads' cache keys. A product's key sits under the products', so a write invalidates both.
export const CATALOG_QUERY_KEY = ['catalog'] as const;
export const PRODUCTS_QUERY_KEY = [...CATALOG_QUERY_KEY, 'products'] as const;
export const GROUPS_QUERY_KEY = [...CATALOG_QUERY_KEY, 'groups'] as const;
export const MARKETS_QUERY_KEY = [...CATALOG_QUERY_KEY, 'markets'] as const;
export const SETTINGS_QUERY_KEY = [...CATALOG_QUERY_KEY, 'settings'] as const;
export const PRICE_MAPPINGS_QUERY_KEY = [...CATALOG_QUERY_KEY, 'price-mappings'] as const;

// The translations tab keeps the revision it shows in the address.
export const REVISION_QUERY_PARAM = 'revision';

// The kinds of product, in the design's order (libs/domains/catalog, PRODUCT_KINDS).
export const PRODUCT_KINDS: readonly ProductKind[] = ['plan', 'add_on', 'service'];
export const PRODUCT_VISIBILITIES: readonly ProductVisibility[] = ['PUBLIC', 'PRIVATE'];

// Metadata limits (libs/domains/catalog): at most 50 pairs, keys of 1-40 such characters, values of
// at most 500 characters.
export const METADATA_MAX_PAIRS = 50;
export const METADATA_KEY_PATTERN = /^[A-Za-z0-9_.-]{1,40}$/;
export const METADATA_KEY_MAX_LENGTH = 40;
export const METADATA_VALUE_MAX_LENGTH = 500;
// The tile a product's kind shows beside its name.
export const PRODUCT_KIND_ICONS: Readonly<Record<ProductKind, LucideIcon>> = {
  plan: Package,
  add_on: PackagePlus,
  service: Wrench,
};
export const PRODUCT_STATUS_FILTERS: readonly ProductStatusFilter[] = ['all', 'active', 'inactive'];
// The group filter's values beside a group key: every product, or the products in no group.
export const ALL_GROUPS = '*';
export const NO_GROUP = '';
export const ALL_KINDS = 'all';
export const INITIAL_PRODUCT_FILTERS: ProductFilters = {
  search: '',
  kind: 'all',
  group: ALL_GROUPS,
  status: 'all',
};

// A product's rules and what its revision grants (libs/domains/catalog, catalog.constants.ts).
export const PRODUCT_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,49}$/;
export const PRODUCT_NAME_MAX_LENGTH = 100;
export const ENTITLEMENT_KEY_PATTERN = /^[a-z][a-z0-9_.:-]{0,63}$/;
export const METER_KEY_PATTERN = /^[a-z][a-z0-9_.-]{0,63}$/;
export const CREDITS_UNIT = 'credits';
export const METER_UNIT_PREFIX = 'meter:';
export const ALLOCATION_UNIT_SUGGESTIONS: readonly string[] = [CREDITS_UNIT, METER_UNIT_PREFIX];
export const UNLIMITED = 'unlimited';
export const LIMIT_MAX = 1_000_000_000;
export const ALLOCATION_AMOUNT_MAX = 1_000_000_000_000;
export const EXPIRATION_DAYS_MAX = 3650;
export const MAX_ENTITLEMENTS_PER_REVISION = 100;
export const MAX_ALLOCATIONS_PER_REVISION = 20;
export const ENTITLEMENT_TYPES: readonly EntitlementType[] = ['limit', 'boolean'];
export const ENTITLEMENT_CHOICES: readonly EntitlementChoice[] = ['SET', 'INCREMENT', 'UNLIMITED'];
export const ALLOCATION_CADENCES: readonly AllocationCadence[] = ['once', 'week', 'month', 'year'];
export const ALLOCATION_EXPIRATIONS: readonly AllocationExpiration[] = [
  'end_of_period',
  'never',
  'after',
];

// A price's rules (libs/domains/catalog, catalog.constants.ts and price.ts).
export const PRICE_TYPES: readonly PriceType[] = ['recurring', 'one_time'];
export const PRICE_INTERVALS: readonly PriceInterval[] = ['month', 'year'];
export const INTERVAL_COUNT_MAX = 12;
// A free trial lasts 1 to 365 days.
export const TRIAL_DAYS_MAX = 365;
export const PRICE_AMOUNT_MAX = 100_000_000_00;
export const CURRENCY_PATTERN = /^[A-Z]{3}$/;

// When customers move to another revision: now (allocations adjust, credits already granted this
// period are not granted twice) or at the end of each subscription period.
export const MIGRATION_TIMINGS: readonly MigrationTiming[] = ['IMMEDIATE', 'NEXT_PERIOD'];

// A translation's limits (libs/domains/catalog, catalog.constants.ts).
export const TRANSLATION_NAME_MAX_LENGTH = 100;
export const SHORT_DESCRIPTION_MAX_LENGTH = 300;
export const DESCRIPTION_MAX_LENGTH = 5000;
export const MAX_HIGHLIGHTS = 20;
export const HIGHLIGHT_MAX_LENGTH = 200;

// A product group's rules (libs/domains/catalog, catalog.constants.ts).
export const GROUP_KEY_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,49}$/;
export const GROUP_SELECTIONS: readonly GroupSelection[] = ['SINGLE', 'MULTIPLE'];

// A market's rules (libs/domains/catalog, catalog.constants.ts).
export const MARKET_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
export const COUNTRY_PATTERN = /^[A-Z]{2}$/;
export const MAX_COUNTRIES_PER_MARKET = 250;
// How many country codes a market's row shows before « +N ».
export const MARKET_COUNTRIES_SHOWN = 6;
// The unknown region of ISO 3166-1 (user-assigned): no market's country.
export const UNKNOWN_REGION = 'ZZ';
// The keys that turn what is typed in the countries field into codes.
export const COUNTRY_SEPARATOR_KEYS: readonly string[] = ['Enter', ',', ' ', ';'];

// The catalog settings' rules (libs/domains/catalog, catalog.constants.ts).
export const CHANGE_TIMINGS: readonly ChangeTiming[] = ['IMMEDIATE', 'NEXT_PERIOD'];
export const LOCALE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/;
export const MAX_SUPPORTED_LOCALES = 50;
// The primary group select's value for « no primary product ».
export const NO_PRIMARY_GROUP = '';

// Region codes the browser names that are not countries a market can hold: groupings, test
// codes, and retired or reserved codes it maps to a current country (DD for Germany, UK for GB…).
export const NOT_COUNTRIES: ReadonlySet<string> = new Set([
  'EU',
  'EZ',
  'UN',
  'QO',
  'XA',
  'XB',
  'AN',
  'BU',
  'CS',
  'DD',
  'DY',
  'FX',
  'HV',
  'NH',
  'RH',
  'SU',
  'TP',
  'UK',
  'VD',
  'YD',
  'YU',
  'ZR',
]);

// How many options a country or currency list shows at once before the search narrows it.
export const PICKER_MAX_SHOWN = 80;
