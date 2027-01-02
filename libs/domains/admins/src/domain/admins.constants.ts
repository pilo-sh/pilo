// The instance's admins (ADR-015 § 4): local accounts, separate from the application's users.
// Each role holds a fixed set of admin scopes (presentation/http/admin-scopes.ts).
export const ADMIN_ROLES = ['owner', 'admin', 'read-only'] as const;

export const ADMIN_ID_PREFIX = 'adm';
export const ADMIN_SESSION_ID_PREFIX = 'ads';

// A passphrase, not a pattern: length is what makes it hard to guess.
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const ADMIN_PASSWORD_MAX_LENGTH = 256;
export const ADMIN_NAME_MAX_LENGTH = 120;
export const ADMIN_EMAIL_MAX_LENGTH = 254;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

// A console session ends after this long without a request, and in any case after its absolute
// lifetime (ADR-015 § 4).
export const ADMIN_SESSION_IDLE_MS = 12 * HOUR_MS;
export const ADMIN_SESSION_LIFETIME_MS = 7 * 24 * HOUR_MS;
// How often a session in use records that it was seen: not one write per request.
export const ADMIN_SESSION_TOUCH_INTERVAL_MS = MINUTE_MS;

// Applications of the instance and the people an operator manages in them (ADR-022 §§ 4–5).
export const APPLICATION_ID_PREFIX = 'app';
// Lower-case letters, digits and inner hyphens: the slug names the application in the console's
// address (the applications table checks the same format).
export const APPLICATION_SLUG_PATTERN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
export const APPLICATION_NAME_MAX_LENGTH = 100;
// A slug is the first segment of the console's address (/<slug>/…): never a word the console uses
// for its own pages, or may use (#325, #362).
export const RESERVED_APPLICATION_SLUGS: ReadonlySet<string> = new Set([
  'account',
  'admin',
  'admins',
  'api',
  'api-keys',
  'app',
  'apps',
  'assets',
  'auth',
  'billing',
  'catalog',
  'checkout-links',
  'console',
  'contact',
  'customers',
  'data',
  'discounts',
  'docs',
  'emails',
  'groups',
  'growth',
  'health',
  'help',
  'identity',
  'invitations',
  'markets',
  'new',
  'notifications',
  'oauth',
  'organizations',
  'overview',
  'payments',
  'products',
  'projects',
  'roles',
  'sales',
  'settings',
  'setup',
  'sign-in',
  'sign-out',
  'sign-up',
  'static',
  'usage',
  'v1',
  'webhooks',
  'workspaces',
]);
// The operator's id for a person: what its identity provider calls them.
export const EXTERNAL_ID_PATTERN = /^[A-Za-z0-9._:@|-]{1,255}$/;
// Groups of applications an operator manages (ADR-022 § 9): named by the operator's own id, in
// the format of a person's.
export const APPLICATION_GROUP_ID_PREFIX = 'agr';
export const APPLICATION_GROUP_NAME_MAX_LENGTH = 100;
// The role a person the operator manages holds in the admins table until they administer the
// default application (the column is that application's role, for releases before #326).
export const PRINCIPAL_DEFAULT_ROLE = 'read-only';
// A one-time sign-in token is exchanged at once by the console.
export const SIGN_IN_TOKEN_LIFETIME_MS = MINUTE_MS;

// Admin API keys (ADR-024): `pak_<40 random chars>`, a prefix of their own so that a secret
// scanner, a log redactor and the instance guard tell them apart from runtime keys (`sk_`). The
// same 40 Crockford base32 characters (200 bits) as a runtime key; the first ones stay visible.
export const ADMIN_KEY_ID_PREFIX = 'adk';
export const ADMIN_KEY_SECRET_PREFIX = 'pak_';
export const ADMIN_KEY_RANDOM_LENGTH = 40;
export const ADMIN_KEY_VISIBLE_LENGTH = 12;
export const ADMIN_KEY_NAME_MAX_LENGTH = 100;
// Who made a key: an admin in the console, or the operator for a principal (ADR-030).
export const ADMIN_KEY_ORIGINS = ['console', 'operator'] as const;
// The operator's identifier of the authorization a key was made for (ADR-030 § 3).
export const ADMIN_KEY_GRANT_ID_MAX_LENGTH = 200;
// A read scope ends so (ADR-013 § 4): what a key holds when its creator names no scope.
export const ADMIN_READ_SCOPE_SUFFIX = '.read';
