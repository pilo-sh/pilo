// Placeholder of a masked value.
export const REDACTED = '[REDACTED]';

// Message of an error whose own message is not known to be safe: its name and code stay.
export const WITHHELD_MESSAGE = 'details withheld';

// Keys whose values are secrets wherever they appear, compared lowercased without `-` and `_`
// (headers in any case, camelCase and snake_case fields). Exact names only: `tokenId`,
// `requestId` or `providerConfigurationId` are kept.
export const SENSITIVE_KEYS = new Set([
  'authorization',
  'proxyauthorization',
  'cookie',
  'setcookie',
  'xsessiontoken',
  'sessiontoken',
  'password',
  'passwd',
  'pass',
  'secret',
  'apisecret',
  'webhooksecret',
  'clientsecret',
  'privatekey',
  'credentials',
  'apikey',
  'token',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  // A verification code (its key is `code` in email variables, never logged); error codes stay.
  'otp',
  'checkouturl',
  'portalurl',
  'reseturl',
  'invitationurl',
  'url',
  'params',
  'query',
  'detail',
]);

// PostgreSQL object names, kept only on an error carrying a SQLSTATE (a database error).
export const SAFE_ERROR_FIELDS = ['constraint', 'table', 'schema', 'column', 'routine'] as const;
// Codes kept on any error: technical families only, which cannot spell a credential.
// - SQLSTATE: 5 characters, digits and uppercase letters (23505, 57P01, 22P02);
// - Node: `E` + uppercase letters and underscores (ECONNREFUSED, EAI_AGAIN), `ERR_` + the same.
export const TECHNICAL_CODE_PATTERNS = [/^[0-9A-Z]{5}$/, /^E[A-Z_]{2,30}$/, /^ERR_[A-Z_]{1,60}$/];
export const SQLSTATE_PATTERN = /^[0-9A-Z]{5}$/;
// Any other short code is kept only on a trusted class, whose codes the code fixes (e.g. a
// provider's error kind on ProviderUnavailableError).
export const SAFE_CODE_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;
export const SAFE_IDENTIFIER_PATTERN = /^[A-Za-z0-9_.-]{1,128}$/;

// Text patterns masked in any string as a last defence: bearer credentials, and the query and
// parameters a database driver may put in a message.
export const BEARER_PATTERN = /\b(bearer|basic)\s+[^\s"',;]+/gi;
export const FAILED_QUERY_PATTERN = /failed query:[\s\S]*/gi;

export const MAX_DEPTH = 6;
export const MAX_CAUSES = 4;
