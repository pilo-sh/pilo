import { fileURLToPath } from 'node:url';
import type { AuditActor } from '@pilo/audit';
import type { RouteAudience } from '@pilo/http';

// Nest injection token of the validated ApiConfig.
export const API_CONFIG = Symbol('API_CONFIG');

export const REQUEST_ID_HEADER = 'x-request-id';
export const REQUEST_ID_PREFIX = 'req';
export const ACCEPTED_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

// Business routes are versioned (docs/API.md → Versioning); health checks are not.
export const API_GLOBAL_PREFIX = 'v1';
// The admin console is served under its own path (apps/console builds with this base URL), and
// the root leads to it.
export const CONSOLE_ROUTE = 'console';
// With CONSOLE_HOST set, the console also answers at the root of its host (#323): a page request
// whose first segment is none of these is the console's.
export const CONSOLE_ROOT_RESERVED_SEGMENTS: ReadonlySet<string> = new Set([
  API_GLOBAL_PREFIX,
  'health',
  'openapi.json',
  'docs',
  CONSOLE_ROUTE,
]);
export const CONSOLE_PAGE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD']);
export const UNVERSIONED_ROUTES = [
  'health/live',
  'health/ready',
  'openapi.json',
  'docs',
  '/',
  CONSOLE_ROUTE,
  `${CONSOLE_ROUTE}/{*path}`,
];

export const BEARER_SCHEME = 'Bearer';

// Audiences the instance guard authenticates; `public` routes pass, any other is refused.
export const GUARDED_AUDIENCES: readonly RouteAudience[] = [
  'admin',
  'admin-session',
  'admin-public',
  'operator',
  'runtime',
];
// The console's audiences: they answer on CONSOLE_HOST only, when it is set (ADR-015 § 2).
export const CONSOLE_AUDIENCES: readonly RouteAudience[] = [
  'admin',
  'admin-session',
  'admin-public',
];
// Audiences whose operations the security audit log records (ADR-013 § 10, ADR-022 § 5).
export const AUDITED_AUDIENCES: readonly string[] = [
  'admin',
  'admin-session',
  'admin-public',
  'operator',
];
// Who acted on the operator API, for the security audit log: the operator key names nobody.
export const OPERATOR_ACTOR: AuditActor = { credential: 'operator' };
// Filters of the application's security audit log (ADR-024 § 8): an admin's or an admin key's id,
// an event name, a route as recorded (`POST /v1/admin/catalog/products`).
export const AUDIT_LOG_ACTOR_PATTERN = /^[A-Za-z0-9._:@|-]{1,255}$/;
export const AUDIT_LOG_EVENT_PATTERN = /^[a-z][a-z_.]{0,63}$/;
export const AUDIT_LOG_ACTION_PATTERN = /^[A-Z]{3,7} \/[A-Za-z0-9/:{}*._-]{0,255}$/;
export const AUDIT_LOG_EXAMPLE_ACTOR = 'adm_01jabcdefghjkmnpqrstvwxyz0';
// Methods that change nothing: no CSRF token required.
export const SAFE_METHODS: readonly string[] = ['GET', 'HEAD', 'OPTIONS'];

export const API_ERROR_CODES = {
  unauthenticated: 'UNAUTHENTICATED',
  insufficientScope: 'INSUFFICIENT_SCOPE',
  forbidden: 'FORBIDDEN',
  csrfTokenInvalid: 'CSRF_TOKEN_INVALID',
  unsupportedMediaType: 'UNSUPPORTED_MEDIA_TYPE',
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

// The console's static output, built by apps/console next to the API in the repository and in
// the image.
export const CONSOLE_FILES_DIRECTORY = new URL('../../console/.output/public/', import.meta.url);
// The SPA's fallback page when the build writes one, else its index (Vite writes index.html).
export const CONSOLE_FALLBACK_PAGES = ['200.html', 'index.html'];
// Build assets carry a content hash in their name: cached for good. Everything else is revalidated.
export const CONSOLE_IMMUTABLE_PREFIX = 'assets/';
export const CONSOLE_IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
export const CONSOLE_REVALIDATED_CACHE = 'no-cache';
export const CONSOLE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
};
// What the console's page may call: its own origin, and the platform of its cloud mode when the
// instance has one (#379). Only this directive: the page's scripts and styles are its own files.
export const CONSOLE_CONTENT_SECURITY_POLICY_HEADER = 'Content-Security-Policy';
export const CONSOLE_CONNECT_SOURCES = "connect-src 'self'";
export const OPENAPI_JSON_ROUTE = 'openapi.json';
export const OPENAPI_VERSION = '3.1.0';
export const JSON_CONTENT_TYPE = 'application/json';
export const OPENAPI_METHODS = [
  'get',
  'put',
  'post',
  'delete',
  'patch',
  'head',
  'options',
] as const;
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
  TWO_FACTOR_TOKEN_INVALID: 'person',
};

// What an authenticator application shows for an account when the application has no name of
// its own to give (#432): no email sender name, and no application in scope.
export const FALLBACK_APPLICATION_DISPLAY_NAME = 'Account';

// Where the instance guard leaves the admin principal of an admin request (Express response
// locals), for the audit (#76). Never the token.
export const ADMIN_PRINCIPAL_LOCAL = 'adminPrincipal';

// The API reference, grouped by audience (#92): each group is one contract with its own credential,
// each tag described with its scopes. Every operation's tag belongs to its audience's group
// (openapi-groups spec).
export const OPENAPI_TAG_GROUPS = [
  {
    name: 'Public',
    tags: [
      { name: 'Health', description: 'Liveness and readiness. No credential.' },
      {
        name: 'Webhooks',
        description:
          'Calls from payment providers, authenticated by their signature. No credential.',
      },
      {
        name: 'Organization logos',
        description:
          'Uploaded organization logos, for an image tag: found by their random id. No credential.',
      },
      {
        name: 'Account avatars',
        description:
          'Photos people uploaded, for an image tag: found by their random id. No credential.',
      },
    ],
  },
  {
    name: 'Runtime API',
    tags: [
      {
        name: 'Auth',
        description: 'Sign-up, sign-in, sign-out, password reset, OAuth. `auth.flows`.',
      },
      { name: 'Account', description: "The signed-in person's session and profile. `users.act`." },
      { name: 'Organizations', description: 'Organizations, members and roles. `users.act`.' },
      {
        name: 'Organizations · Access',
        description: 'Invitations and access requests of an organization. `users.act`.',
      },
      {
        name: 'Invitations',
        description: "The signed-in person's organization invitations. `users.act`.",
      },
      {
        name: 'Organizations · Directory',
        description:
          'Organizations, members and pending invitations read by your backend without a person. `organizations.read`.',
      },
      {
        name: 'Projects',
        description: 'Projects and their members. `projects.read` / `projects.write`.',
      },
      {
        name: 'Projects · Access',
        description:
          'Invitations and access requests of a project. `projects.read` / `projects.write`.',
      },
      {
        name: 'Project invitations',
        description:
          "The signed-in person's project invitations. `projects.read` / `projects.write`.",
      },
      { name: 'Catalog', description: 'The public catalog. `catalog.read`.' },
      {
        name: 'Checkout links',
        description:
          'Links an admin shares to buy one price, read by the SaaS app to start a checkout. `billing.read`.',
      },
      {
        name: 'Organizations · Subscriptions',
        description:
          "An organization's entitlements, subscriptions, purchases, allocations. `billing.read`.",
      },
      {
        name: 'Organizations · Billing',
        description:
          'Checkouts, customer portal, plan changes, cancellation. `billing.read` / `billing.manage`.',
      },
      {
        name: 'Organizations · Credits',
        description: "An organization's credits and usage. `usage.read`.",
      },
      {
        name: 'Usage',
        description:
          'Usage events and credit reservations, reported by a backend. `usage.read` / `usage.write`.',
      },
      { name: 'Early access', description: 'Early access requests. `forms.submit`.' },
      { name: 'Contact', description: 'Contact messages. `forms.submit`.' },
    ],
  },
  {
    name: 'Admin API',
    tags: [
      {
        name: 'Admin · Console session',
        description:
          "The console's first run, sign-in and session, on the console's host only. The session is an HttpOnly cookie; every unsafe request with it sends the session's CSRF token in `x-csrf-token`.",
      },
      {
        name: 'Admin · Admins',
        description:
          "The instance's admins and their roles; at least one owner always remains. `admin.admins.read` / `admin.admins.manage` (owners only).",
      },
      {
        name: 'Admin · Catalog',
        description:
          'Products, prices, groups, markets, translations. `admin.catalog.read` / `admin.catalog.write`.',
      },
      {
        name: 'Admin · Billing',
        description:
          'Payment provider, its credentials, settings, price mappings. `admin.billing.read` / `admin.billing.configure`.',
      },
      {
        name: 'Admin · Subscriptions',
        description:
          'Commerce of an organization, subscriptions, purchases, webhook events. `admin.subscriptions.read` / `admin.subscriptions.manage`.',
      },
      {
        name: 'Admin · Identity',
        description:
          'Identity settings, OAuth providers, accounts, roles, permissions. `admin.identity.read` / `admin.identity.write`.',
      },
      {
        name: 'Admin · Organizations',
        description:
          'Organization and project settings. `admin.organizations.read` / `admin.organizations.write`.',
      },
      {
        name: 'Admin · API keys',
        description:
          'Runtime API keys and their delegation (`admin.api-keys.grant.*`). `admin.api-keys.read` / `admin.api-keys.manage`.',
      },
      {
        name: 'Admin · Admin keys',
        description:
          "The application's admin API keys (`pak_…`, ADR-024): bearer credentials of the admin API for one application, bounded by their creator's role at each request. Created, listed and revoked with a console session only. `admin.admin-keys.read` / `admin.admin-keys.manage` (owners and admins).",
      },
      {
        name: 'Admin · Audit',
        description:
          "The application's security audit events (ADR-024 § 8). `admin.audit.read` (owners and admins).",
      },
      {
        name: 'Admin · Usage',
        description:
          'Meters, sources, pricing versions, credits, usage settings. `admin.usage.read` / `admin.usage.manage`.',
      },
      {
        name: 'Admin · Content',
        description:
          'Early access and contact settings. `admin.content.read` / `admin.content.write`.',
      },
      {
        name: 'Admin · Email',
        description:
          'Email settings, templates, test sends. `admin.email.read` / `admin.email.write`.',
      },
      {
        name: 'Admin · Data',
        description:
          'Collections of application data the SaaS defines for itself (ADR-014). `admin.data.read` / `admin.data.write`.',
      },
      {
        name: 'Admin · Webhooks',
        description:
          "Endpoints receiving the instance's signed events, their secrets and settings (ADR-018). `admin.webhooks.read` / `admin.webhooks.manage`.",
      },
    ],
  },
  {
    name: 'Operator API',
    tags: [
      {
        name: 'Operator',
        description:
          'For an operator serving several applications from one instance (ADR-022): applications, the people who administer them, and their console sign-in. Opened by the operator key (`OPERATOR_API_KEY`) alone; without that key the routes do not exist (`404`).',
      },
    ],
  },
] as const;
