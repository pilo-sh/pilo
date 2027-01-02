import { ADMIN_AREAS, type AdminScopeName, RUNTIME_SCOPES, runtimeGrantScope } from '@pilo/http';
import type { AdminRole } from '../../domain/admins.types.js';

// The console's session cookie: `__Host-` binds it to the console's exact host, over HTTPS, for
// every path (browsers also accept it on http://localhost). HttpOnly: the console's script never
// reads it.
export const ADMIN_SESSION_COOKIE = '__Host-platform-console';
// Every unsafe request made with the session cookie carries this header, equal to the session's
// CSRF token (returned at sign-in and by GET /v1/admin/session).
export const ADMIN_CSRF_HEADER = 'x-csrf-token';
// The application an admin request acts for (#326): the one the console's path names, sent by the
// console with every admin request; the default application without it.
export const ADMIN_APPLICATION_HEADER = 'x-pilo-application';

// Once each: an area with a single scope names it twice.
const ALL_ADMIN_SCOPES: string[] = [
  ...new Set(Object.values(ADMIN_AREAS).flatMap((area) => [area.read, area.write])),
];
// Managing the instance's admins is the owner's alone.
const ADMIN_SCOPES_BUT_MANAGING_ADMINS = ALL_ADMIN_SCOPES.filter(
  (scope) => scope !== ADMIN_AREAS.admins.write,
);
// A read-only admin reads the application, not who reaches it: neither its admin API keys nor its
// security audit log (ADR-024), which owners and admins read.
const READ_ONLY_EXCLUDED: ReadonlySet<string> = new Set([
  ADMIN_AREAS.adminKeys.read,
  ADMIN_AREAS.audit.read,
]);
const READ_ADMIN_SCOPES: AdminScopeName[] = Object.values(ADMIN_AREAS)
  .map((area) => area.read)
  .filter((scope) => !READ_ONLY_EXCLUDED.has(scope));
// Owners and admins may give any runtime scope to a new API key (ADR-013 § 4).
const ALL_GRANT_SCOPES = RUNTIME_SCOPES.map((scope) => runtimeGrantScope(scope));

// The admin scopes each role holds (ADR-015 § 4, ADR-013 § 4). Owners alone manage the instance's
// admins. What a role may give an admin API key, and what such a key may use while its creator
// holds the role, is these scopes within ADMIN_KEY_SCOPES (ADR-024 § 3): not another table.
export const ADMIN_ROLE_SCOPES: Readonly<Record<AdminRole, readonly string[]>> = {
  owner: [...ALL_ADMIN_SCOPES, ...ALL_GRANT_SCOPES],
  admin: [...ADMIN_SCOPES_BUT_MANAGING_ADMINS, ...ALL_GRANT_SCOPES],
  'read-only': READ_ADMIN_SCOPES,
};

export const ADMIN_ERROR_CODES = {
  credentialsInvalid: 'ADMIN_CREDENTIALS_INVALID',
  setupClosed: 'ADMIN_SETUP_CLOSED',
  setupTokenInvalid: 'ADMIN_SETUP_TOKEN_INVALID',
  notFound: 'ADMIN_NOT_FOUND',
  emailTaken: 'ADMIN_EMAIL_TAKEN',
  lastOwner: 'ADMIN_LAST_OWNER',
  passwordInvalid: 'ADMIN_PASSWORD_INVALID',
  applicationNotFound: 'APPLICATION_NOT_FOUND',
  applicationSlugTaken: 'APPLICATION_SLUG_TAKEN',
  applicationSlugReserved: 'APPLICATION_SLUG_RESERVED',
  applicationLastOwner: 'APPLICATION_LAST_OWNER',
  applicationDefault: 'APPLICATION_IS_DEFAULT',
  applicationDeletionBlocked: 'APPLICATION_DELETION_BLOCKED',
  principalNotFound: 'PRINCIPAL_NOT_FOUND',
  principalSoleOwner: 'PRINCIPAL_SOLE_OWNER',
  applicationGrouped: 'APPLICATION_GROUPED',
  groupNotFound: 'GROUP_NOT_FOUND',
  groupNotEmpty: 'GROUP_NOT_EMPTY',
  groupSoleOwner: 'GROUP_SOLE_OWNER',
  groupHasNoOwner: 'GROUP_HAS_NO_OWNER',
  invalidRequest: 'INVALID_REQUEST',
  adminKeyNotFound: 'ADMIN_KEY_NOT_FOUND',
  adminKeyGrantTaken: 'ADMIN_KEY_GRANT_TAKEN',
  insufficientScope: 'INSUFFICIENT_SCOPE',
} as const;

// Security audit events of the console's sessions (ADR-013 § 10).
export const ADMIN_AUDIT_EVENTS = {
  setupCompleted: 'admin.setup_completed',
  signedIn: 'admin.signed_in',
  signInFailed: 'admin.sign_in_failed',
  signedOut: 'admin.signed_out',
  passwordChanged: 'admin.password_changed',
  created: 'admin.created',
  roleChanged: 'admin.role_changed',
  removed: 'admin.removed',
  // Admin API keys (ADR-024).
  keyCreated: 'admin_key.created',
  keyRevoked: 'admin_key.revoked',
} as const;

// What an admin API key is, as listed (ADR-024 § 7).
export const ADMIN_KEY_STATUSES = ['active', 'expired', 'revoked', 'creator_removed'] as const;
export const ADMIN_KEY_ID_EXAMPLE = 'adk_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const ADMIN_KEY_PREFIX_EXAMPLE = 'pak_k3m9x2pq';
export const ADMIN_KEY_SECRET_EXAMPLE = 'pak_k3m9x2pq...';

export const ADMIN_ID_EXAMPLE = 'adm_01jabcdefghjkmnpqrstvwxyz0';

export const ADMIN_EMAIL_EXAMPLE = 'owner@example.com';

// Security audit events of the operator API (ADR-022 §§ 5 and 9, ADR-013 § 10); a reading (a
// person's applications, a group, its people) is recorded as the generic operator operation.
export const OPERATOR_AUDIT_EVENTS = {
  applicationCreated: 'operator.application_created',
  applicationDeleted: 'operator.application_deleted',
  principalRoleSet: 'operator.principal_role_set',
  principalRemoved: 'operator.principal_removed',
  principalUpdated: 'operator.principal_updated',
  principalDeleted: 'operator.principal_deleted',
  sessionOpened: 'operator.session_opened',
  applicationMoved: 'operator.application_moved',
  groupSet: 'operator.group_set',
  groupDeleted: 'operator.group_deleted',
  groupPrincipalRoleSet: 'operator.group_principal_role_set',
  groupPrincipalRemoved: 'operator.group_principal_removed',
} as const;

export const APPLICATION_ID_EXAMPLE = 'app_01jabcdefghjkmnpqrstvwxyz0';
export const APPLICATION_SLUG_EXAMPLE = 'acme';
export const EXTERNAL_ID_EXAMPLE = 'usr_01jabcdefghjkmnpqrstvwxyz0';
export const GROUP_EXTERNAL_ID_EXAMPLE = 'team_01jabcdefghjkmnpqrstvwxyz0';
// A one-time token must not be kept by anything between the instance and the operator.
export const NO_STORE = 'no-store';
