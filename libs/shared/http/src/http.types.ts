import type { ADMIN_AREAS, RUNTIME_AREAS } from './http.constants.js';

// Machine-readable context of an error, e.g. { remainingAttempts: 2 }, { retryAfter: 60 },
// { fields: [{ path: 'email', message: '…' }] }. Optional and additive.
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

// admin: delegated admin token (ADR-013) · runtime: API key · public: no credential.
export type RouteAudience = 'admin' | 'runtime' | 'public';

export type AdminArea = (typeof ADMIN_AREAS)[keyof typeof ADMIN_AREAS];

export type AdminScopeName = AdminArea['read'] | AdminArea['write'];

export type RuntimeArea = (typeof RUNTIME_AREAS)[keyof typeof RUNTIME_AREAS];

export type RuntimeScopeName = RuntimeArea['read'] | RuntimeArea['write'];
