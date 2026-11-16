import {
  ADMIN_AREAS,
  type AdminScopeName,
  RUNTIME_SCOPES,
  runtimeGrantScope,
} from '@pilo-platform/http';
import type { AdminRole } from '../../domain/admins.types.js';

// The console's session cookie: `__Host-` binds it to the console's exact host, over HTTPS, for
// every path (browsers also accept it on http://localhost). HttpOnly: the console's script never
// reads it.
export const ADMIN_SESSION_COOKIE = '__Host-platform-console';
// Every unsafe request made with the session cookie carries this header, equal to the session's
// CSRF token (returned at sign-in and by GET /v1/admin/session).
export const ADMIN_CSRF_HEADER = 'x-csrf-token';

const ALL_ADMIN_SCOPES: string[] = Object.values(ADMIN_AREAS).flatMap((area) => [
  area.read,
  area.write,
]);
const READ_ADMIN_SCOPES: AdminScopeName[] = Object.values(ADMIN_AREAS).map((area) => area.read);
// Owners and admins may give any runtime scope to a new API key (ADR-013 § 4).
const ALL_GRANT_SCOPES = RUNTIME_SCOPES.map((scope) => runtimeGrantScope(scope));

// The admin scopes each role holds (ADR-015 § 4, ADR-013 § 4). Owners will alone manage the
// instance's admins (Issue #112, next step).
export const ADMIN_ROLE_SCOPES: Readonly<Record<AdminRole, readonly string[]>> = {
  owner: [...ALL_ADMIN_SCOPES, ...ALL_GRANT_SCOPES],
  admin: [...ALL_ADMIN_SCOPES, ...ALL_GRANT_SCOPES],
  'read-only': READ_ADMIN_SCOPES,
};

export const ADMIN_ERROR_CODES = {
  credentialsInvalid: 'ADMIN_CREDENTIALS_INVALID',
  setupClosed: 'ADMIN_SETUP_CLOSED',
  setupTokenInvalid: 'ADMIN_SETUP_TOKEN_INVALID',
  invalidRequest: 'INVALID_REQUEST',
} as const;

// Security audit events of the console's sessions (ADR-013 § 10).
export const ADMIN_AUDIT_EVENTS = {
  setupCompleted: 'admin.setup_completed',
  signedIn: 'admin.signed_in',
  signInFailed: 'admin.sign_in_failed',
  signedOut: 'admin.signed_out',
} as const;

export const ADMIN_EMAIL_EXAMPLE = 'owner@example.com';
