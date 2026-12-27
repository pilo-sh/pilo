export const METER_REPOSITORY = Symbol('METER_REPOSITORY');
export const USAGE_SOURCE_REPOSITORY = Symbol('USAGE_SOURCE_REPOSITORY');
export const PRICING_VERSION_REPOSITORY = Symbol('PRICING_VERSION_REPOSITORY');
export const USAGE_SETTINGS_REPOSITORY = Symbol('USAGE_SETTINGS_REPOSITORY');
export const CREDITS_STORE = Symbol('CREDITS_STORE');
export const PAYLOAD_HASHER = Symbol('PAYLOAD_HASHER');

// Ports implemented by apps/api with the identity, organizations, catalog and api-keys
// domains.
export const USAGE_PERSON_RESOLVER = Symbol('USAGE_PERSON_RESOLVER');
export const USAGE_ORGANIZATION_DIRECTORY = Symbol('USAGE_ORGANIZATION_DIRECTORY');
export const ALLOCATION_SOURCE = Symbol('ALLOCATION_SOURCE');
export const USAGE_CREDENTIAL_DIRECTORY = Symbol('USAGE_CREDENTIAL_DIRECTORY');

export const BILLING_PERMISSION = 'billing.manage';
export const LEDGER_PAGE_SIZE = 100;
// The admin's recent usage events of an organization, per page (#534).
export const USAGE_EVENTS_PAGE_SIZE = 50;
export const USAGE_GROUPINGS = ['day', 'meter', 'project'] as const;
export const MAX_REPORT_DAYS = 366;
export const DAY_IN_MS = 86_400_000;
// The meters list shows each meter's activity over this many days, today included.
export const METER_ACTIVITY_DAYS = 30;
