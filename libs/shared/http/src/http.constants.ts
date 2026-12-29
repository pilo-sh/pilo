import { RequestMethod } from '@nestjs/common';
import type { SchemaObject } from '@nestjs/swagger';
import type { RuntimeScopeName } from './http.types.js';

// The customer's backend calls Pilo server to server: the TCP peer is that backend, not the
// visitor. It forwards the visitor's address in this header, trusted only because the request
// carries a valid API key (apps/api InstanceAuthGuard).
export const CLIENT_IP_HEADER = 'x-client-ip';
export const CLIENT_IP_EXAMPLE = '203.0.113.7';

// Session token of the signed-in person the caller acts for (identity domain). Sent with the
// API key: the API key authenticates the caller, the session token the person.
export const SESSION_TOKEN_HEADER = 'x-session-token';

// The idempotency key of a create that may be retried, as a header (docs/API.md → Idempotency).
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';

// Where the instance guard leaves the id of the API key that authenticated a runtime request
// (Express response locals).
export const API_KEY_ID_LOCAL = 'apiKeyId';
// The application a request acts for, once its credential named one (#324).
export const APPLICATION_ID_LOCAL = 'applicationId';

export const HTTP_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  apiKeyRequired: 'API_KEY_REQUIRED',
  clientIpRequired: 'CLIENT_IP_REQUIRED',
  sessionRequired: 'SESSION_REQUIRED',
  unauthenticated: 'UNAUTHENTICATED',
} as const;

// Validation messages list the first issues only.
export const MAX_REPORTED_VALIDATION_ISSUES = 5;

export const ERROR_ENVELOPE_SCHEMA: SchemaObject = {
  type: 'object',
  required: ['code', 'message', 'requestId'],
  properties: {
    code: { type: 'string', description: 'Stable, machine-readable error code.' },
    message: { type: 'string', description: 'Human-readable message.' },
    requestId: { type: 'string', description: 'Correlation ID of the request.' },
    details: {
      type: 'object',
      description:
        'Optional machine-readable context: `remainingAttempts`, `retryAfter` (seconds), `fields` (invalid inputs), `reason` (the SMTP error code of a failed email).',
    },
  },
  example: {
    code: 'INVALID_REQUEST',
    message: 'Invalid request: email: Invalid email address',
    requestId: 'req_01jabc',
  },
};

// Pages of the runtime API's lists (docs/API.md → Pagination): a caller that asks nothing gets
// the first hundred items.
export const PAGE_LIMITS = { default: 100, max: 100 } as const;
export const CURSOR_MAX_LENGTH = 512;
export const CURSOR_ENCODING = 'base64url';
// A list is ordered by a few columns at most: a longer key is not one of any list.
export const CURSOR_KEY_MAX_PARTS = 8;

// Where a named schema lives: in the JSON Schema Zod writes, then in the OpenAPI contract.
export const ZOD_DEFINITION_REF_PREFIX = '#/$defs/';
export const OPENAPI_SCHEMA_REF_PREFIX = '#/components/schemas/';
// What each named schema looked like where it was first used, by name: Zod keeps only the last
// schema given a name, so two different schemas under one name are caught here (zod.ts).
export const NAMED_SCHEMA_SOURCES = new Map<string, string>();
// The error envelope's name in the contract's `components.schemas`.
export const ERROR_ENVELOPE_SCHEMA_NAME = 'Error';

// Where a route's decorator leaves its error codes for the contract's finishing step, which
// moves them onto each response and removes the extension.
export const ERROR_CODES_EXTENSION = 'x-error-codes';

export const ERROR_RESPONSE_DESCRIPTIONS: Record<number, string> = {
  400: 'Invalid request (`INVALID_REQUEST`, `CLIENT_IP_REQUIRED`).',
  401: 'Missing or invalid credentials (`UNAUTHENTICATED`).',
  402: 'Not enough credits (`INSUFFICIENT_CREDITS`); `details.available` gives what can still be reserved.',
  404: 'Resource not found.',
  409: 'Business or resource conflict.',
  422: 'Value not allowed by the instance configuration.',
  429: 'Rate limit exceeded (`RATE_LIMITED`); see the `Retry-After` header.',
  500: 'Internal error (`INTERNAL_ERROR`).',
  502: 'A provider of the instance failed (for example the SMTP server).',
  503: 'Not ready.',
};

export const RETRY_AFTER_HEADER_SCHEMA = {
  'Retry-After': { description: 'Seconds to wait.', schema: { type: 'integer' } },
} as const;

// Who may call a route (ADR-007, ADR-013). A route without it is refused (default deny).
export const ROUTE_AUDIENCE_METADATA = 'platform:route-audience';
// The scope a route requires (ADR-013 §§ 4, 8): an admin scope on admin routes, a runtime scope on
// runtime routes. A route without one is refused.
export const ROUTE_SCOPE_METADATA = 'platform:route-scope';
// The scopes an admin route requires beside its own: a route that acts in a second area (billing
// creating catalog entries) is refused to a credential that holds one of the two only.
export const ROUTE_ADDITIONAL_SCOPES_METADATA = 'platform:route-additional-scopes';
// A route about the instance as a whole, not about one application (ADR-022 § 8): it does not
// exist on an operated instance.
export const ROUTE_INSTANCE_LEVEL_METADATA = 'platform:route-instance-level';
// An admin route a console session alone opens (ADR-024 § 6): no bearer credential is read there,
// neither an admin key nor the admin secret.
export const ROUTE_SESSION_ONLY_METADATA = 'platform:route-session-only';
// What such a route answers there, to everyone.
export const NOT_ON_OPERATED_INSTANCE_CODE = 'NOT_ON_OPERATED_INSTANCE';
export const NOT_ON_OPERATED_INSTANCE_DESCRIPTION =
  'On an instance run by an operator, this route does not exist (`NOT_ON_OPERATED_INSTANCE`).';
export const ADMIN_SECURITY_SCHEME = 'admin-token';
// The console's session cookie (ADR-015 § 4).
export const ADMIN_SESSION_SECURITY_SCHEME = 'admin-session';
// The operator key of an instance that has one (ADR-022 § 5).
export const OPERATOR_SECURITY_SCHEME = 'operator-key';
// Where the instance guard, or the sign-in that opened it, leaves the admin a console session stands
// for (Express response locals), for the audit.
export const ADMIN_ACCOUNT_LOCAL = 'adminAccount';
// Where the instance guard leaves the admin scopes the request's admin credential holds for its
// application (Express response locals): its role's for a console session.
export const ADMIN_SCOPES_LOCAL = 'adminScopes';
// Where the instance guard leaves the admin API key a request presented (ADR-024), for the audit.
export const ADMIN_KEY_LOCAL = 'adminKey';

// Admin scopes by area (ADR-013 § 4): reading routes (GET) require the area's read scope, the
// others its write scope, unless a route declares its own with AdminScope.
export const ADMIN_AREAS = {
  // The instance's admins (ADR-015 § 4): managing them is the owner's alone.
  admins: { read: 'admin.admins.read', write: 'admin.admins.manage' },
  catalog: { read: 'admin.catalog.read', write: 'admin.catalog.write' },
  billing: { read: 'admin.billing.read', write: 'admin.billing.configure' },
  subscriptions: { read: 'admin.subscriptions.read', write: 'admin.subscriptions.manage' },
  identity: { read: 'admin.identity.read', write: 'admin.identity.write' },
  organizations: { read: 'admin.organizations.read', write: 'admin.organizations.write' },
  apiKeys: { read: 'admin.api-keys.read', write: 'admin.api-keys.manage' },
  usage: { read: 'admin.usage.read', write: 'admin.usage.manage' },
  content: { read: 'admin.content.read', write: 'admin.content.write' },
  email: { read: 'admin.email.read', write: 'admin.email.write' },
  // Endpoints receiving the instance's signed events (ADR-018).
  webhooks: { read: 'admin.webhooks.read', write: 'admin.webhooks.manage' },
  // Application data collections (ADR-014).
  data: { read: 'admin.data.read', write: 'admin.data.write' },
  // The application's admin API keys (ADR-024): created, listed and revoked with a console session
  // only, never with a bearer credential.
  adminKeys: { read: 'admin.admin-keys.read', write: 'admin.admin-keys.manage' },
  // The application's security audit log (ADR-024): read only, one scope for the area.
  audit: { read: 'admin.audit.read', write: 'admin.audit.read' },
} as const;

// What an admin API key never holds nor uses, whatever its creator's role (ADR-024 § 5): who
// administers the application (its admins and their roles), and the credentials themselves
// (admin keys of any kind, creating, changing or revoking runtime API keys). Listing the runtime API keys
// stays open: it shows no secret. The instance guard refuses these routes to a key before it reads
// the key's scopes, so a key holding one (a row changed by hand) still opens nothing.
export const ADMIN_KEY_REFUSED_SCOPES: readonly string[] = [
  ADMIN_AREAS.admins.read,
  ADMIN_AREAS.admins.write,
  ADMIN_AREAS.adminKeys.read,
  ADMIN_AREAS.adminKeys.write,
  ADMIN_AREAS.apiKeys.write,
];

// Every admin scope an admin API key may hold (ADR-024 § 3), once, in catalog order: the admin
// scopes of the catalog but the refused ones. Never a delegation scope (`admin.api-keys.grant.*`):
// a key delegates nothing.
export const ADMIN_KEY_SCOPES = [
  ...new Set(Object.values(ADMIN_AREAS).flatMap((area) => [area.read, area.write])),
].filter((scope) => !ADMIN_KEY_REFUSED_SCOPES.includes(scope));

// Response of an admin route to a valid admin credential without the route's scope.
export const ADMIN_FORBIDDEN_DESCRIPTION =
  'The admin credential lacks the scope this route requires (`INSUFFICIENT_SCOPE`), or is an admin API key on a route no admin key opens (`ADMIN_KEY_NOT_ALLOWED`, ADR-024).';
// What an admin API key is answered on a route no key opens, whatever its scopes (ADR-024 § 5).
export const ADMIN_KEY_NOT_ALLOWED_CODE = 'ADMIN_KEY_NOT_ALLOWED';

// Runtime scopes by area (ADR-013 § 8), held by API keys. Single-scope areas use it for both.
export const RUNTIME_AREAS = {
  // Anonymous product flows: email check, sign-up, sign-in, sign-out, password reset, OAuth.
  authFlows: { read: 'auth.flows', write: 'auth.flows' },
  // Public forms: early access requests, contact messages.
  forms: { read: 'forms.submit', write: 'forms.submit' },
  // The signed-in person: session, profile, organizations, members, invitations, access requests.
  users: { read: 'users.act', write: 'users.act' },
  // An application's backend, without a person: organizations, their members and pending
  // invitations, read only. Never a write.
  organizations: { read: 'organizations.read', write: 'organizations.read' },
  projects: { read: 'projects.read', write: 'projects.write' },
  catalog: { read: 'catalog.read', write: 'catalog.read' },
  billing: { read: 'billing.read', write: 'billing.manage' },
  usage: { read: 'usage.read', write: 'usage.write' },
  // Emails the application writes itself, sent with the instance's settings.
  emails: { read: 'emails.send', write: 'emails.send' },
} as const;

// Every runtime scope, once (ADR-013 § 8).
export const RUNTIME_SCOPES = [
  ...new Set(Object.values(RUNTIME_AREAS).flatMap((area) => [area.read, area.write])),
] as [RuntimeScopeName, ...RuntimeScopeName[]];

// Application data scopes (ADR-014 § 5, amending ADR-013 §§ 4, 8): a dynamic namespace recognized
// by grammar, one read and one write scope per collection. Whether a collection exists is decided by
// the instance when a key is created, never by the grammar. A collection key has no dot, so a scope
// parses unambiguously (same grammar as the data domain's collection keys).
export const DATA_COLLECTION_PATTERN = /^[a-z][a-z0-9-]{0,40}$/;
export const DATA_SCOPE_PATTERN = /^data\.([a-z][a-z0-9-]{0,40})\.(read|write)$/;
// The scope a data route declares, resolved per request from its `:collection` path parameter.
export const DATA_COLLECTION_PARAM = 'collection';
export const DATA_SCOPE_TEMPLATES = {
  read: 'data.{collection}.read',
  write: 'data.{collection}.write',
} as const;

// Delegation authority (ADR-013 § 4): an admin credential may give a runtime scope to a new API key
// only if its scopes carry the matching delegation scope, `admin.api-keys.grant.<runtime scope>`.
// These scopes protect no route: they are capabilities of the credential, derived from the runtime
// catalog.
export const RUNTIME_GRANT_SCOPE_PREFIX = 'admin.api-keys.grant.';

// Where the instance guard leaves the runtime scopes the admin credential may delegate (Express
// response locals): those of its delegation scopes, or all of them for the transitional admin secret.
export const GRANTABLE_RUNTIME_SCOPES_LOCAL = 'grantableRuntimeScopes';

// Where a controller names the audit event of its admin operation and adds structured details
// (Express response locals), read by apps/api's audit interceptor (ADR-013 § 10).
export const AUDIT_EVENT_LOCAL = 'auditEvent';
export const AUDIT_DETAILS_LOCAL = 'auditDetails';

// Response of a runtime route to a valid API key without the route's scope.
export const RUNTIME_FORBIDDEN_DESCRIPTION =
  'The API key lacks the scope this route requires (`INSUFFICIENT_SCOPE`), or the person lacks the permission the action requires.';

// The API reference section of each admin area (ADR-013 § 4): an admin route is listed under the area
// of its scope, so sections always match scopes.
export const ADMIN_AREA_TAGS: Record<string, string> = {
  admins: 'Admin · Admins',
  catalog: 'Admin · Catalog',
  billing: 'Admin · Billing',
  subscriptions: 'Admin · Subscriptions',
  identity: 'Admin · Identity',
  organizations: 'Admin · Organizations',
  'api-keys': 'Admin · API keys',
  usage: 'Admin · Usage',
  content: 'Admin · Content',
  email: 'Admin · Email',
  data: 'Admin · Data',
  webhooks: 'Admin · Webhooks',
  'admin-keys': 'Admin · Admin keys',
  audit: 'Admin · Audit',
};
export const ADMIN_SCOPE_PATTERN = /^admin\.([a-z-]+)\.[a-z]+$/;

// HTTP methods served with an area's read scope.
export const ADMIN_READ_METHODS: readonly RequestMethod[] = [RequestMethod.GET, RequestMethod.HEAD];
export const API_KEY_SECURITY_SCHEME = 'api-key';

// CSV exports (#217): what a spreadsheet would read as a formula, and the file's framing.
export const CSV_FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'] as const;
export const CSV_LINE_BREAK = '\r\n';
export const UTF8_BOM = '\uFEFF';
export const CSV_CONTENT_TYPE = 'text/csv; charset=utf-8';
