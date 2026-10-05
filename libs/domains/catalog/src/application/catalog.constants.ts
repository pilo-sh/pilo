export const OFFER_REPOSITORY = Symbol('OFFER_REPOSITORY');
export const OFFER_REVISION_REPOSITORY = Symbol('OFFER_REVISION_REPOSITORY');
export const PRICE_REPOSITORY = Symbol('PRICE_REPOSITORY');
export const CATALOG_SETTINGS_REPOSITORY = Symbol('CATALOG_SETTINGS_REPOSITORY');
export const OFFER_GROUP_REPOSITORY = Symbol('OFFER_GROUP_REPOSITORY');
export const MARKET_REPOSITORY = Symbol('MARKET_REPOSITORY');
export const OFFER_TRANSLATION_REPOSITORY = Symbol('OFFER_TRANSLATION_REPOSITORY');
export const COMMERCE_STORE = Symbol('COMMERCE_STORE');

// Ports implemented by apps/api with the identity and organizations domains.
export const CATALOG_PERSON_RESOLVER = Symbol('CATALOG_PERSON_RESOLVER');
export const CATALOG_ORGANIZATION_DIRECTORY = Symbol('CATALOG_ORGANIZATION_DIRECTORY');

// Permission of the organizations catalog needed to see subscriptions, purchases and
// allocations.
export const BILLING_PERMISSION = 'billing.manage';
// One millisecond: allocation periods starting before a boundary belong to the revision in
// force before it.
export const INSTANT_MS = 1;
