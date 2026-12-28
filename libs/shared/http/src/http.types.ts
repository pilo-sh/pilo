import type { z } from 'zod';
import type { ADMIN_AREAS, RUNTIME_AREAS } from './http.constants.js';
import type { pageQuerySchema } from './http.schemas.js';

// Machine-readable context of an error, e.g. { remainingAttempts: 2 }, { retryAfter: 60 },
// { fields: [{ path: 'email', message: '…' }] }, { reason: 'EAUTH' }. Optional and additive.
export type ErrorDetails = Record<string, unknown>;

export interface ErrorEnvelope {
  code: string;
  message: string;
  requestId: string;
  details?: ErrorDetails;
}

export interface HttpErrorOptions {
  headers?: Record<string, string>;
  details?: ErrorDetails;
}

export interface InvalidField {
  path: string;
  message: string;
}

export type SchemaDirection = 'input' | 'output';

// admin: console session or admin credential (ADR-015 § 4, ADR-024) · runtime: API key · public:
// no credential.
// `admin-session`: any signed-in admin of the console, whatever their role (their session itself);
// `admin-public`: the console's sign-in and first run, without a credential, on the console's host
// only (ADR-015 § 4). `operator`: the operator API, opened by the operator key alone, on an instance
// that has one (ADR-022 § 5).
export type RouteAudience =
  | 'admin'
  | 'admin-session'
  | 'admin-public'
  | 'operator'
  | 'runtime'
  | 'public';

export type AdminArea = (typeof ADMIN_AREAS)[keyof typeof ADMIN_AREAS];

export type AdminScopeName = AdminArea['read'] | AdminArea['write'];

export type RuntimeArea = (typeof RUNTIME_AREAS)[keyof typeof RUNTIME_AREAS];

export type RuntimeScopeName = RuntimeArea['read'] | RuntimeArea['write'];

export type AuditTrailDetails = Record<string, string | number | boolean | null | string[]>;

// What an admin controller may add to the audit record of its operation (ADR-013 § 10).
export interface AuditTrail {
  event(name: string): void;
  details(details: AuditTrailDetails): void;
}

// What an admin credential may delegate to a new API key (ADR-013 § 4, ADR-014 § 5): the runtime
// scopes of its delegation scopes, data scopes included, and, for the transitional admin secret
// only, every data scope (the instance then accepts those of its usable collections).
export interface RuntimeGrants {
  scopes: string[];
  everyDataScope: boolean;
}

// A CSV cell: text, a number or a flag, or empty.
export type CsvCell = string | number | boolean | null;

// What a caller asks of a list of the runtime API (docs/API.md → Pagination).
export type PageQuery = z.output<typeof pageQuerySchema>;

// One page of a list, as the runtime API answers it.
export interface Page<T> {
  items: T[];
  pageInfo: { nextCursor: string | null };
}

// The admin a console session stands for, as a route a session alone opens reads them.
export interface ConsoleAdminIdentity {
  id: string;
  email: string;
  name: string;
}
