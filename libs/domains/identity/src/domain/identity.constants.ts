// Readable ID prefixes (docs/API.md → IDs) of the records Better Auth creates.
export const ID_PREFIXES = {
  user: 'usr',
  session: 'ses',
  account: 'cred',
  verification: 'ver',
} as const;

// Whether an account may use the product (`WAITLIST` waits for an invitation or a manual grant).
export const ACCESS_LEVELS = ['GRANTED', 'WAITLIST'] as const;
// Where the account's address stands in early access (#507): a request an admin invited, or one
// still waiting.
export const EARLY_ACCESS_STATUSES = ['pending', 'invited', 'declined'] as const;
// Why the admin cannot delete an account yet (#216): it owns a TEAM organization, or one of its
// organizations has a running paid subscription.
export const ACCOUNT_DELETION_BLOCKERS = [
  'OWNS_ORGANIZATIONS',
  'HAS_ACTIVE_SUBSCRIPTIONS',
] as const;
export const DEFAULT_SIGN_UP_ACCESS = 'GRANTED';

export const AUTHENTICATION_METHODS = ['pwd', 'otp', 'hwk', 'fed', 'rec'] as const;

// Why sessions ended, as `session.revoked` tells it (ADR-028 §§ 4, 6).
export const SESSION_REVOCATION_REASONS = [
  'sign_out',
  'revoked',
  'credentials_changed',
  'password_reset',
  'admin',
  'account_deleted',
] as const;
// At most this many session ids per `session.revoked` event; more make several events.
export const SESSION_REVOKED_EVENT_MAX_IDS = 100;
export const SESSION_REVOKED_EVENT_TYPE = 'session.revoked';
// The longest user agent kept with a session.
export const USER_AGENT_MAX_LENGTH = 512;
// What is shown of a session's address: its /24 (IPv4) or /48 (IPv6) network.
export const IPV4_SHOWN_OCTETS = 3;
export const IPV6_SHOWN_GROUPS = 3;
// What a user agent names (ADR-028 § 4). The order matters: Edge and Opera name Chrome too, Chrome names Safari, iOS names macOS.
export const SESSION_BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
export const SESSION_SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

// Session lifetimes (ADR-028 § 5). The defaults are the lifetimes before they were settings.
export const DEFAULT_SESSION_LIFETIMES = { idleDays: 30, maxDays: null, extendAfterHours: 24 };
export const SESSION_LIFETIME_MAX_DAYS = 365;
export const SESSION_EXTEND_AFTER_MAX_HOURS = 168;
export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

// Sign-in method of accounts with a password; OAuth methods are provider ids.
export const PASSWORD_SIGN_IN_METHOD = 'password';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const LOCALE_PATTERN = /^[a-z]{2}(-[A-Z]{2})?$/;
export const EMAIL_MAX_LENGTH = 254;
export const FIRST_NAME_MAX_LENGTH = 100;
export const AVATAR_URL_MAX_LENGTH = 2048;
// Uploaded avatars (ADR-027): a random public id, 40 Crockford base32 characters (200 bits).
export const ACCOUNT_AVATAR_ID_PREFIX = 'avt';
export const ACCOUNT_AVATAR_ID_LENGTH = 40;
export const ACCOUNT_AVATAR_ID_PATTERN = /^avt_[0-9a-hjkmnp-tv-z]{40}$/;
// Where Pilo serves an uploaded avatar: a path of the API, on whichever host serves it.
export const ACCOUNT_AVATAR_PATH = '/v1/account-avatars/';
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// Verification codes: 6 digits, valid 10 minutes, a new one at most every minute.
export const VERIFICATION_CODE_LENGTH = 6;
export const VERIFICATION_CODE_PATTERN = /^\d{6}$/;
export const VERIFICATION_CODE_TTL_SECONDS = 600;
export const VERIFICATION_CODE_RESEND_SECONDS = 60;

// Password reset links: valid 1 hour, built from the instance template, e.g.
// `https://app.example.com/reset-password?token={token}`.
export const PASSWORD_RESET_TTL_SECONDS = 3600;
export const PASSWORD_RESET_TOKEN_PLACEHOLDER = '{token}';
export const PASSWORD_RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
export const URL_TEMPLATE_MAX_LENGTH = 500;
export const URL_TEMPLATE_PROTOCOLS = ['https:', 'http:'];

// OAuth providers an instance can configure: built-in providers (their id is their type) and
// any number of OpenID Connect providers declared by the admin (`oidc`, with their own id).
export const BUILT_IN_OAUTH_PROVIDERS = [
  'google',
  'github',
  'microsoft',
  'apple',
  'gitlab',
  'linkedin',
  'discord',
  'slack',
] as const;
export const OIDC_PROVIDER_TYPE = 'oidc';
export const OAUTH_PROVIDER_TYPES = [...BUILT_IN_OAUTH_PROVIDERS, OIDC_PROVIDER_TYPE] as const;
export const OAUTH_PROVIDER_ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;
export const OAUTH_DISPLAY_NAME_MAX_LENGTH = 60;
export const OAUTH_SCOPE_PATTERN = /^[\x21\x23-\x5B\x5D-\x7E]{1,100}$/;
export const OAUTH_MAX_SCOPES = 20;
export const DEFAULT_OIDC_SCOPES = ['openid', 'email', 'profile'];
// Microsoft Entra ID tenant (`common`, `organizations`, `consumers` or a tenant id/domain).
export const MICROSOFT_TENANT_PATTERN = /^[A-Za-z0-9.-]{1,100}$/;
// Apple Developer team id and key id.
export const APPLE_ID_PATTERN = /^[A-Z0-9]{10}$/;
export const APPLE_PRIVATE_KEY_MAX_LENGTH = 4096;
export const OAUTH_CLIENT_ID_MAX_LENGTH = 255;
export const OAUTH_CLIENT_SECRET_MAX_LENGTH = 1024;
export const OAUTH_STATE_PATTERN = /^[A-Za-z0-9_-]{16,256}$/;
export const OAUTH_CODE_MAX_LENGTH = 2048;
// Locale of accounts created through OAuth when the caller gives none.
export const DEFAULT_LOCALE = 'en';

// A sign-in is recent for 10 minutes (#32): an account without a password proves it, instead of its
// current password, before a two-factor change. Any method counts, a provider's included.
export const RECENT_AUTHENTICATION_MAX_AGE_SECONDS = 600;

// Attempt limits: 5 wrong passwords → 60 s, 3 wrong codes → 15 min.
// `currentPassword` counts the wrong current passwords of a signed-in person (per account, #404),
// as sign-in counts them per address.
export const ATTEMPT_POLICIES = {
  signIn: { scope: 'sign-in', maxFailures: 5, lockSeconds: 60 },
  signUpCode: { scope: 'sign-up-code', maxFailures: 3, lockSeconds: 900 },
  currentPassword: { scope: 'current-password', maxFailures: 5, lockSeconds: 60 },
  // The code of an email change, per account, as the sign-up code per address (#404).
  emailChangeCode: { scope: 'email-change-code', maxFailures: 3, lockSeconds: 900 },
  // Wrong two-factor codes and recovery codes of an account (#432), across the second step of a
  // sign-in, turning two-factor on and turning it off: 5 → 15 minutes. Longer than a wrong
  // password's lock: a code has six digits, and whoever reaches this count knows the password.
  twoFactorCode: { scope: 'two-factor-code', maxFailures: 5, lockSeconds: 900 },
} as const;

// Two-factor authentication (#432): time-based codes (TOTP, RFC 6238) and recovery codes.
export const TWO_FACTOR_CODE_PATTERN = /^\d{6}$/;
// Recovery codes: 10 of them, 10 characters each, written `XXXXX-XXXXX`; the hyphen and the case
// are the person's to type or not.
export const RECOVERY_CODE_COUNT = 10;
export const RECOVERY_CODE_PATTERN = /^[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}$/;
// The pending token of a sign-in waiting for its second step: 5 minutes, 5 wrong codes.
export const TWO_FACTOR_CHALLENGE_TTL_SECONDS = 300;
export const TWO_FACTOR_CHALLENGE_MAX_FAILURES = 5;
export const TWO_FACTOR_PENDING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
// How the first step of a sign-in was passed; a provider is `oauth:<provider id>`.
export const TWO_FACTOR_FIRST_STEPS = {
  password: 'password',
  passwordReset: 'password-reset',
  signUpCode: 'sign-up-code',
  oauthPrefix: 'oauth:',
} as const;
// The method each first step proves (ADR-028 § 3): a reset ends with a sign-in by the new password.
export const FIRST_STEP_METHODS = {
  [TWO_FACTOR_FIRST_STEPS.password]: 'pwd',
  [TWO_FACTOR_FIRST_STEPS.passwordReset]: 'pwd',
  [TWO_FACTOR_FIRST_STEPS.signUpCode]: 'otp',
} as const;
