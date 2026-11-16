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
