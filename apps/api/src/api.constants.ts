import { fileURLToPath } from 'node:url';

// Nest injection token of the validated ApiConfig.
export const API_CONFIG = Symbol('API_CONFIG');

export const REQUEST_ID_HEADER = 'x-request-id';
export const REQUEST_ID_PREFIX = 'req';
export const ACCEPTED_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

// Business routes are versioned (docs/API.md → Versioning); health checks are not.
export const API_GLOBAL_PREFIX = 'v1';
export const UNVERSIONED_ROUTES = ['health/live', 'health/ready', 'openapi.json', 'docs'];

export const BEARER_SCHEME = 'Bearer';

export const API_ERROR_CODES = {
  unauthenticated: 'UNAUTHENTICATED',
  insufficientScope: 'INSUFFICIENT_SCOPE',
  forbidden: 'FORBIDDEN',
  notFound: 'NOT_FOUND',
  rateLimited: 'RATE_LIMITED',
  notReady: 'NOT_READY',
  internalError: 'INTERNAL_ERROR',
  requestError: 'REQUEST_ERROR',
} as const;

// Framework errors (unknown route, malformed JSON, body too large…) mapped to stable codes.
export const ERROR_CODES_BY_STATUS: Record<number, string> = {
  400: 'INVALID_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
};

export const HEALTH_OK_SCHEMA = {
  type: 'object',
  properties: { status: { type: 'string', const: 'ok' } },
} as const;

// The API reference, served by ApiDocsController when enabled.
export const API_DOCS_ROUTE = 'docs';
export const OPENAPI_JSON_ROUTE = 'openapi.json';
export const OPENAPI_VERSION = '3.1.0';
export const API_VERSION = '0.1.0';

// Environment used to build the OpenAPI document without a real database or secret: the pool
// connects lazily and no request is served.
export const OPENAPI_GENERATION_ENV = {
  DATABASE_URL: 'postgres://openapi:openapi@localhost:5432/openapi',
  AUTH_SECRET: 'openapi-generation-placeholder-auth-secret',
  ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  API_DOCS_ENABLED: 'false',
  LOG_LEVEL: 'fatal',
} as const;

// Admin API as an OAuth resource server (ADR-013 §§ 2–5).

// Nest injection token of the AdminTrustPolicy.
export const ADMIN_TRUST_POLICY = Symbol('ADMIN_TRUST_POLICY');

// The trust policy is part of the release (the image digest covers it), never of the deployment:
// no environment variable can replace it. Resolved from both src/ and dist/.
export const ADMIN_TRUST_POLICY_FILE = fileURLToPath(
  new URL('../admin-trust-policy.json', import.meta.url),
);

// Token profile (§ 5): ceilings a trust policy cannot loosen.
export const ADMIN_TOKEN_TYPE = 'at+jwt';
export const ADMIN_TOKEN_ALGORITHMS = ['ES256', 'EdDSA'] as const;
export const ADMIN_TOKEN_MAX_LIFETIME_SECONDS = 600;
export const ADMIN_TOKEN_CLOCK_SKEW_SECONDS = 60;
export const ADMIN_TOKEN_REQUIRED_CLAIMS = ['iss', 'aud', 'exp', 'iat', 'sub', 'client_id', 'jti'];
export const ADMIN_TOKEN_MAX_CLAIM_LENGTH = 256;
export const ADMIN_TOKEN_MAX_SCOPE_LENGTH = 4096;

// delegated: a service acting for a person (sub, client_id, act.sub) · machine: a service acting
// for no one (sub = client_id, no act).
export const ADMIN_PRINCIPAL_SHAPES = ['delegated', 'machine'] as const;

// The issuer's keys (§ 3): refreshed periodically and on an unknown kid, at most once per
// cooldown; the last keys obtained are kept while the issuer is unreachable, but never beyond the
// maximum stale age, after which every admin token is refused (fail closed).
export const JWKS_MAX_AGE_MS = 10 * 60_000;
export const JWKS_MAX_STALE_MS = 60 * 60_000;
export const JWKS_REFETCH_COOLDOWN_MS = 30_000;
export const JWKS_FETCH_TIMEOUT_MS = 5000;
export const JWKS_MAX_BYTES = 64 * 1024;

// Authentication failures beyond this many per window are recorded once per window in the security
// audit log (ADR-013 § 10), using the rate limiter's counters. Two kinds, counted apart: the calling
// service (no valid credential: UNAUTHENTICATED), per caller address; the person (wrong password or
// code, invalid session or reset token), per visitor address when the trusted backend gives it.
export const AUTHENTICATION_FAILURE_RULES = {
  caller: {
    count: { name: 'authentication-failures:caller', limit: 20, windowSeconds: 600 },
    audited: { name: 'authentication-failures-audited:caller', limit: 1, windowSeconds: 600 },
  },
  person: {
    count: { name: 'authentication-failures:person', limit: 20, windowSeconds: 600 },
    audited: { name: 'authentication-failures-audited:person', limit: 1, windowSeconds: 600 },
  },
} as const;

// At most this many failures are being counted at once; beyond, a failure is not counted (logged):
// a burst during a saturation never piles up work (ADR-013 § 10, best-effort).
export const AUTHENTICATION_FAILURES_MAX_IN_FLIGHT = 16;

// Error codes that are authentication failures, by kind (the error envelope filter reads them).
export const AUTHENTICATION_FAILURE_CODES: Record<string, 'caller' | 'person'> = {
  UNAUTHENTICATED: 'caller',
  INVALID_CREDENTIALS: 'person',
  INVALID_CODE: 'person',
  SESSION_INVALID: 'person',
  RESET_TOKEN_INVALID: 'person',
};

// Where the instance guard leaves the admin principal of an admin request (Express response
// locals), for the audit (#76). Never the token.
export const ADMIN_PRINCIPAL_LOCAL = 'adminPrincipal';
