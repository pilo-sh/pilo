import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import type { SessionClient } from '../application/identity.types.js';
import type { OAuthFlow, SessionGate } from './identity.types.js';

export const IDENTITY_CONSTRAINTS = {
  uniqueEmail: 'auth_users_email_unique',
  uniqueSessionToken: 'auth_sessions_token_unique',
  sessionsUserIndex: 'auth_sessions_user_id_idx',
  accountsUserIndex: 'auth_accounts_user_id_idx',
  verificationsIdentifierIndex: 'auth_verifications_identifier_idx',
  attemptsPrimaryKey: 'authentication_attempts_pkey',
  accountsProviderIndex: 'auth_accounts_provider_account_idx',
  singleSettingsRowCheck: 'identity_settings_single_row_check',
  twoFactorChallengesUserIndex: 'auth_two_factor_challenges_user_id_idx',
  uniqueAvatarId: 'account_avatars_id_unique',
  avatarContentTypeCheck: 'account_avatars_content_type_check',
  avatarAccountForeignKey: 'account_avatars_account_fk',
} as const;

export const IDENTITY_SETTINGS_ROW_ID = 1;
// The avatar a public request names (ADR-027 § 2), set for one transaction only.
export const PRESENTED_AVATAR_SETTING = 'app.account_avatar_id';
// The types a stored avatar may have: @pilo/images's, written here since drizzle-kit reads the
// schema without the workspace packages. The check constraint holds them.
export const STORED_AVATAR_CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const BETTER_AUTH_LOGGER_CONTEXT = 'BetterAuth';
// Fixed messages written for Better Auth's log lines: its own text is never written (#70).
export const BETTER_AUTH_LOG_MESSAGES: Record<string, string> = {
  error: 'Better Auth error',
  warn: 'Better Auth warning',
  info: 'Better Auth info',
  success: 'Better Auth info',
  debug: 'Better Auth debug',
};
export const ATTEMPT_SUBJECT_HASH_ALGORITHM = 'sha256';

// Better Auth runs embedded: its HTTP handler is never mounted, only its server API is called.
// The base URL is required by the library but never reachable from outside.
export const BETTER_AUTH_INTERNAL_BASE_URL = 'http://platform.internal';

// Sessions last 30 days and are extended at most once a day while they are used.
// Better Auth's own bound on a session; Pilo sets each session's end from the application's
// lifetimes (ADR-028 § 5), never beyond this.
export const SESSION_EXPIRES_IN_SECONDS = 365 * 24 * 3600;

// Session tokens are stored hashed (ADR-013 § 9): `sha256:<hex>` of the token, so a database read
// yields no usable session. The migration that hashed existing sessions uses the same format.
export const SESSION_TOKEN_HASH_PREFIX = 'sha256:';
export const SESSION_MODEL = 'session';
// Better Auth's verification model: a reset link's value is the account id (#497).
export const VERIFICATION_MODEL = 'verification';
export const VERIFICATION_VALUE_FIELD = 'value';
export const SESSION_TOKEN_FIELD = 'token';
// Better Auth's model and fields of a credential: a password, or a provider identity.
export const ACCOUNT_MODEL = 'account';
export const ACCOUNT_PROVIDER_FIELD = 'providerId';
export const ACCOUNT_IDENTITY_FIELD = 'accountId';
// Adapter calls whose argument may name session tokens (where, data, update).
export const SESSION_TOKEN_ADAPTER_METHODS = new Set([
  'create',
  'findOne',
  'findMany',
  'count',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'consumeOne',
  'incrementOne',
]);

// How Better Auth's email OTP plugin names the verification of an email change (its
// `toOTPIdentifier('change-email', '<email>-<new email>')`): Pilo deletes it to cancel a change.
export const EMAIL_CHANGE_CODE_TYPE = 'change-email';
export const EMAIL_CHANGE_IDENTIFIER_PREFIX = 'change-email-otp-';
// Its refusal of an address another account holds carries a message and no code.
export const EMAIL_IN_USE_MESSAGE = 'Email already in use';
// PostgreSQL's unique violation: two changes to the same address at once.
export const UNIQUE_VIOLATION_CODE = '23505';

// Password reset tokens are stored hashed: a database leak does not expose usable links.
export const PASSWORD_RESET_IDENTIFIER_PREFIX = 'reset-password:';

// OAuth runs without a browser on Pilo's side: Better Auth's redirects after the callback
// are only read to learn the outcome (success, or the error code).
export const OAUTH_SUCCESS_URL = `${BETTER_AUTH_INTERNAL_BASE_URL}/oauth/success`;
export const OAUTH_ERROR_URL = `${BETTER_AUTH_INTERNAL_BASE_URL}/oauth/error`;
export const OAUTH_STATE_PARAMETER = 'state';
export const OAUTH_ERROR_PARAMETER = 'error';

// Callback error codes of Better Auth, translated into OAuth results.
export const OAUTH_CALLBACK_ERRORS = {
  denied: 'access_denied',
  emailAlreadyUsed: 'account_not_linked',
  emailMissing: ['email_not_found', 'email_not_verified'],
  stateInvalid: [
    'state_mismatch',
    'state_not_found',
    'invalid_callback_request',
    'state_security_mismatch',
  ],
} as const;
export const UNKNOWN_OAUTH_FAILURE = 'unknown';

// What a provider callback is completed for: set by the authenticator around Better Auth's
// callback, read by the hooks Better Auth calls during it (better-auth.ts).
export const OAUTH_FLOW = new AsyncLocalStorage<OAuthFlow>();

// Linking a provider to a signed-in account (#424). Better Auth keeps an OAuth state under this
// identifier (its `getAuthStateVerificationIdentifier`); a link's state carries the account in
// `link.userId` (Better Auth's) and the session that started it in this field (Pilo's).
export const OAUTH_STATE_IDENTIFIER_PREFIX = 'auth-state:';
export const LINK_SESSION_STATE_FIELD = 'linkSessionId';
// Callback error codes of a link: Better Auth's for an identity another account holds, and the
// refusals of Pilo's own gate (better-auth.ts → validateUserInfo).
export const OAUTH_LINK_ERRORS = {
  identityInUse: 'account_already_linked_to_different_user',
  alreadyLinked: 'sign_in_method_already_linked',
  emailNotVerified: 'email_not_verified',
  stateMismatch: 'state_mismatch',
} as const;

// Better Auth's provider id for password credentials.
export const CREDENTIAL_PROVIDER_ID = 'credential';

// Error codes of Better Auth's server API, translated into port results.
export const BETTER_AUTH_ERRORS = {
  invalidCredentials: 'INVALID_EMAIL_OR_PASSWORD',
  emailNotVerified: 'EMAIL_NOT_VERIFIED',
  invalidCode: 'INVALID_OTP',
  expiredCode: 'OTP_EXPIRED',
  tooManyCodeAttempts: 'TOO_MANY_ATTEMPTS',
  userNotFound: 'USER_NOT_FOUND',
  invalidToken: 'INVALID_TOKEN',
  invalidPassword: 'INVALID_PASSWORD',
  credentialAccountNotFound: 'CREDENTIAL_ACCOUNT_NOT_FOUND',
} as const;

// Apple client secrets are JWTs signed by Pilo (ES256), regenerated well before expiry:
// the registry rebuilds Better Auth (and so signs a new secret) at least once a day.
export const APPLE_AUDIENCE = 'https://appleid.apple.com';
export const APPLE_CLIENT_SECRET_TTL_SECONDS = 7 * 24 * 3600;
export const BETTER_AUTH_MAX_AGE_MS = 24 * 3600 * 1000;
// The registry's entry outside any application scope (better-auth-registry.ts, #495).
export const UNSCOPED_REGISTRY_KEY = '';
export const MICROSOFT_DEFAULT_TENANT = 'common';

// Two-factor authentication (#432). TOTP as authenticator applications compute it (RFC 6238):
// HMAC-SHA1, 6 digits, 30-second steps, a 160-bit secret; the previous and the next step are
// accepted for clock drift.
export const TOTP_ALGORITHM = 'sha1';
export const TOTP_OTPAUTH_ALGORITHM = 'SHA1';
export const TOTP_DIGITS = 6;
export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DRIFT_STEPS = 1;
export const TOTP_SECRET_BYTES = 20;
export const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
// Recovery codes: 10 characters of 32 that are not mistaken for one another (no 0, 1, I, O),
// stored as `hmac-sha256:<hex>` keyed with the instance secret.
export const RECOVERY_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const RECOVERY_CODE_LENGTH = 10;
export const RECOVERY_CODE_GROUP_LENGTH = 5;
export const RECOVERY_CODE_HASH_ALGORITHM = 'sha256';
export const RECOVERY_CODE_HASH_PREFIX = 'hmac-sha256:';
export const RECOVERY_CODE_HASH_CONTEXT = 'pilo.identity.two-factor.recovery-code';
// Pending tokens: 256 random bits, stored as `sha256:<hex>` like session tokens.
export const PENDING_TOKEN_BYTES = 32;
export const PENDING_TOKEN_HASH_PREFIX = 'sha256:';

// Who a session may be created for: set by the authenticator around every call that opens one,
// read by the session hook Better Auth calls before it writes a session (better-auth.ts).
export const SESSION_GATE = new AsyncLocalStorage<SessionGate>();
// The visitor of the request in progress, as the application forwards it (ADR-028 § 4): stored
// with a session born during the request.
export const SESSION_CLIENT = new AsyncLocalStorage<SessionClient>();
// What tells the application's endpoints that sessions ended (webhooks, ADR-018): apps/api.
export const IDENTITY_EVENT_WRITER = Symbol('IDENTITY_EVENT_WRITER');

// Whether the two-factor authentication of an `auth_users` row is on (#432): a setup still pending
// is not. Written with its table names: Drizzle drops them from the columns of a single-table
// selection, which a subquery on another table cannot do without.
export const ACCOUNT_TWO_FACTOR_ON = sql<boolean>`exists (
  select 1 from "auth_two_factors"
  where "auth_two_factors"."user_id" = "auth_users"."id"
    and "auth_two_factors"."enabled_at" is not null
)`;
