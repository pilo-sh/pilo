export const PRODUCT_REPOSITORY = Symbol('PRODUCT_REPOSITORY');
export const PRODUCT_REVISION_REPOSITORY = Symbol('PRODUCT_REVISION_REPOSITORY');
export const PRICE_REPOSITORY = Symbol('PRICE_REPOSITORY');
export const CATALOG_SETTINGS_REPOSITORY = Symbol('CATALOG_SETTINGS_REPOSITORY');
export const PRODUCT_GROUP_REPOSITORY = Symbol('PRODUCT_GROUP_REPOSITORY');
export const MARKET_REPOSITORY = Symbol('MARKET_REPOSITORY');
export const PRODUCT_TRANSLATION_REPOSITORY = Symbol('PRODUCT_TRANSLATION_REPOSITORY');
export const COMMERCE_STORE = Symbol('COMMERCE_STORE');

// Ports implemented by apps/api with the identity and organizations domains.
export const CATALOG_PERSON_RESOLVER = Symbol('CATALOG_PERSON_RESOLVER');
export const CATALOG_ORGANIZATION_DIRECTORY = Symbol('CATALOG_ORGANIZATION_DIRECTORY');
export const CATALOG_CUSTOMER_DIRECTORY = Symbol('CATALOG_CUSTOMER_DIRECTORY');
export const CATALOG_PAYMENT_HEALTH = Symbol('CATALOG_PAYMENT_HEALTH');
export const CUSTOMER_COMMERCE_READER = Symbol('CUSTOMER_COMMERCE_READER');
export const CATALOG_SUBSCRIPTION_PROVIDERS = Symbol('CATALOG_SUBSCRIPTION_PROVIDERS');
export const CATALOG_SUBSCRIPTION_DISCOUNTS = Symbol('CATALOG_SUBSCRIPTION_DISCOUNTS');
// Told when a product or one of its prices changed (billing mirrors them at its provider).
export const CATALOG_PRODUCT_CHANGES = Symbol('CATALOG_PRODUCT_CHANGES');

// The admin's Sales lists.
export const SALES_LIST_LIMITS = { default: 50, max: 100 } as const;
// A Sales export holds at most this many rows (#217): narrow the dates beyond.
export const SALES_EXPORT_MAX_ROWS = 10_000;
// A search names at most this many organizations; a broader one is refined by the admin.
export const SALES_ORGANIZATION_SEARCH_LIMIT = 100;
// « Ended » stat of the Sales list: ended within these last days.
export const SALES_RECENT_DAYS = 30;

// Permission of the organizations catalog needed to see subscriptions, purchases and
// allocations.
export const BILLING_PERMISSION = 'billing.manage';
// One millisecond: allocation periods starting before a boundary belong to the revision in
// force before it.
export const INSTANT_MS = 1;

// The worker renews or ends due autonomous subscriptions on time, so their events leave even
// when nobody reads them (ADR-018): a sweep every minute, a bounded batch of organizations each.
export const SUBSCRIPTION_SWEEP_INTERVAL_MS = 60_000;
export const SUBSCRIPTION_SWEEP_BATCH = 100;

// A migration preview lists at most this many moves (#218); its counts stay exact.
export const MIGRATION_PREVIEW_MAX_MOVES = 1000;
