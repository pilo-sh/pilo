export const PRODUCT_ID_PREFIX = 'prd';
export const PRODUCT_REVISION_ID_PREFIX = 'prv';
export const PRICE_ID_PREFIX = 'prc';
export const SUBSCRIPTION_ID_PREFIX = 'sub';
export const PURCHASE_ID_PREFIX = 'pur';
export const ALLOCATION_ID_PREFIX = 'alc';
export const PRODUCT_GROUP_ID_PREFIX = 'grp';
export const MARKET_ID_PREFIX = 'mkt';

// Descriptive only: how products combine is set by their group, never by their kind.
export const PRODUCT_KINDS = ['plan', 'add_on', 'service'] as const;
// PUBLIC: listed for a pricing page. PRIVATE: unlisted, sold through a checkout link or by the
// admin only (#239).
export const PRODUCT_VISIBILITIES = ['PUBLIC', 'PRIVATE'] as const;
// SINGLE: at most one effectively active product of the group per organization; MULTIPLE: any.
export const GROUP_SELECTIONS = ['SINGLE', 'MULTIPLE'] as const;
export const GROUP_KEY_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,49}$/;
export const PRODUCT_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,49}$/;
export const PRODUCT_NAME_MAX_LENGTH = 100;

export const PRICE_TYPES = ['recurring', 'one_time'] as const;
export const PRICE_INTERVALS = ['month', 'year'] as const;
export const CURRENCY_PATTERN = /^[A-Z]{3}$/;
// Amounts in minor units (2900 = 29.00).
export const PRICE_AMOUNT_MAX = 100_000_000_00;
export const INTERVAL_COUNT_MAX = 12;
// A free trial lasts at most a year.
export const TRIAL_DAYS_MAX = 365;

export const ENTITLEMENT_TYPES = ['boolean', 'limit'] as const;
export const ENTITLEMENT_MODES = ['SET', 'INCREMENT'] as const;
export const ENTITLEMENT_KEY_PATTERN = /^[a-z][a-z0-9_.:-]{0,63}$/;
export const UNLIMITED = 'unlimited';
export const LIMIT_MAX = 1_000_000_000;
export const MAX_ENTITLEMENTS_PER_REVISION = 100;

// `credits` or `meter:<meter key>`.
export const CREDITS_UNIT = 'credits';
export const METER_UNIT_PREFIX = 'meter:';
export const METER_KEY_PATTERN = /^[a-z][a-z0-9_.-]{0,63}$/;
export const ALLOCATION_CADENCES = ['once', 'week', 'month', 'year'] as const;
export const ALLOCATION_EXPIRATIONS = ['end_of_period', 'never', 'after'] as const;
export const ALLOCATION_AMOUNT_MAX = 1_000_000_000_000;
export const EXPIRATION_DAYS_MAX = 3650;
export const MAX_ALLOCATIONS_PER_REVISION = 20;

export const SUBSCRIPTION_STATUSES = ['active', 'canceled', 'ended'] as const;
// AUTONOMOUS: the catalog renews it lazily. BILLING: only billing advances or ends it, never the
// passing of time (docs/BILLING.md § 5.2).
export const SUBSCRIPTION_MANAGEMENTS = ['AUTONOMOUS', 'BILLING'] as const;
// A subscription as the admin's Sales list shows it: ending is cancelled at period end, past
// due is a failed renewal in its grace (billing).
// trialing (#240): in its free trial, not past due nor ending.
export const SALES_SUBSCRIPTION_STATUSES = [
  'trialing',
  'active',
  'past_due',
  'ending',
  'ended',
] as const;
export const PURCHASE_STATUSES = ['completed', 'refunded'] as const;
export const CHANGE_TIMINGS = ['IMMEDIATE', 'NEXT_PERIOD'] as const;
export const CANCEL_TIMINGS = ['IMMEDIATE', 'END_OF_PERIOD'] as const;
// Why a subscription is canceled (#533), the list payment providers use.
export const CANCELLATION_REASONS = [
  'TOO_EXPENSIVE',
  'MISSING_FEATURES',
  'SWITCHED_SERVICE',
  'UNUSED',
  'CUSTOMER_SERVICE',
  'LOW_QUALITY',
  'TOO_COMPLEX',
  'OTHER',
] as const;
export const CANCELLATION_COMMENT_MAX_LENGTH = 500;
export const ALLOCATION_REASONS = ['start', 'renewal', 'transition', 'purchase'] as const;
export const QUANTITY_MAX = 10_000;

export const DAY_IN_MS = 86_400_000;
export const DAYS_PER_WEEK = 7;
export const MONTHS_PER_YEAR = 12;
export const WEEKS_PER_YEAR = 52;

// Markets: commercial zones, independent from locale and currency.
export const MARKET_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
export const COUNTRY_PATTERN = /^[A-Z]{2}$/;
export const MAX_COUNTRIES_PER_MARKET = 250;

// Editorial descriptions, per product revision and locale.
export const LOCALE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/;
export const LOCALE_SEPARATOR = '-';
export const TRANSLATION_NAME_MAX_LENGTH = 100;
export const SHORT_DESCRIPTION_MAX_LENGTH = 300;
export const DESCRIPTION_MAX_LENGTH = 5000;
export const MAX_HIGHLIGHTS = 20;
export const HIGHLIGHT_MAX_LENGTH = 200;
export const MAX_SUPPORTED_LOCALES = 50;

// What the catalog tells the customer's systems (ADR-018 § 2): its subscriptions and purchases,
// whatever sold or granted them. Billing reports what only it sees (past due, expired checkouts).
export const CATALOG_EVENT_TYPES = [
  'subscription.started',
  'subscription.renewed',
  'subscription.canceled',
  'subscription.resumed',
  'subscription.ended',
  'subscription.changed',
  'purchase.completed',
  'purchase.refunded',
] as const;

// Free key-value pairs a SaaS hangs on a product or a price (an icon key, a CMS id), never read
// by Pilo (#239).
export const METADATA_KEYS_MAX = 50;
export const METADATA_KEY_PATTERN = /^[A-Za-z0-9_.-]{1,40}$/;
export const METADATA_VALUE_MAX_LENGTH = 500;
