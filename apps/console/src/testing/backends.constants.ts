// What the stub of the instance answers (backends.ts).

// What only a self-hosted instance has (ADR-022 § 8): its first run, the password of its admins,
// managing them from the console, and what whoever runs the instance decides.
export const INSTANCE_LEVEL_ROUTES: readonly RegExp[] = [
  /^(GET|POST) \/v1\/admin\/setup$/,
  /^POST \/v1\/admin\/session$/,
  /^PUT \/v1\/admin\/session\/password$/,
  /^POST \/v1\/admin\/admins$/,
  /^(PATCH|DELETE) \/v1\/admin\/admins\/[^/]+$/,
  /^PUT \/v1\/admin\/webhooks\/settings$/,
];

// A new application, as its admin API reads it: nothing set up yet.
export const APPLICATION_READS: Readonly<Record<string, unknown>> = {
  'GET /v1/admin/email/settings': { configured: false },
  'GET /v1/admin/identity/settings': {
    signUpAccess: 'GRANTED',
    passwordResetUrlTemplate: null,
    sessions: { idleDays: 30, maxDays: null, extendAfterHours: 24 },
    updatedAt: null,
  },
  'GET /v1/admin/catalog/products': { items: [] },
  'GET /v1/admin/api-keys': { items: [] },
  'GET /v1/admin/billing/provider': { configured: false, provider: null, mode: null },
  'GET /v1/admin/webhooks/endpoints': { items: [] },
  'GET /v1/admin/webhooks/settings': { allowPrivateAddresses: false, updatedAt: null },
};

// When the stub's pending second factor expires, and how many wrong codes end it.
export const TWO_FACTOR_EXPIRES_AT = '2026-12-10T12:05:00.000Z';
export const TWO_FACTOR_MAX_MISSES = 5;

// The stub's clock for what it dates, and how long an invitation link works.
export const STUB_NOW = '2026-12-10T12:00:00.000Z';
export const STUB_INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// The stub's payments (testing/billing.ts): its connection, the tax codes it knows, its clock.
export const STUB_BILLING_CONFIGURATION = 'bpc_stub';
export const STUB_BILLING_NOW = '2026-12-10T12:00:00.000Z';
// The scopes a key may never hold (docs/API.md), and the audit log's page size in the stub.
export const STUB_KEY_FORBIDDEN_SCOPE = /^admin\.(admins|admin-keys)\.|^admin\.api-keys\.manage$/;
export const STUB_AUDIT_PAGE_SIZE = 2;
// What the stub takes as an organization's logo (ADR-026), and where it serves an uploaded one.
export const STUB_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const STUB_LOGO_MAX_BYTES = 256 * 1024;
export const STUB_LOGO_PATH = '/v1/organization-logos/';

// How many of the provider's products a page of its catalog lists.
export const STUB_PROVIDER_PAGE_SIZE = 2;
export const STUB_TAX_CODES = [
  { code: 'txcd_10000000', name: 'General services', merchantOfRecordEligible: false },
  { code: 'txcd_10103001', name: 'SaaS, business use', merchantOfRecordEligible: true },
];
