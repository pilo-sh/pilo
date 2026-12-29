// Nest injection token of the AuditLog port.
export const AUDIT_LOG = Symbol('AUDIT_LOG');
export const AUDIT_POOL = Symbol('AUDIT_POOL');
// Nest injection token of the AuditLogReader port (ADR-024 § 8).
export const AUDIT_LOG_READER = Symbol('AUDIT_LOG_READER');

export const AUDIT_EVENT_ID_PREFIX = 'aud';

// What happened (ADR-013 § 10). Admin operations use the generic one unless the route names a more
// precise event (a key creation is a durable delegation).
export const AUDIT_EVENTS = {
  adminOperation: 'admin.operation',
  // An authenticated admin credential refused for lacking the route's scope.
  adminAccessDenied: 'admin.access_denied',
  // An operation of the operator API (ADR-022 § 5), unless the route names a more precise event.
  operatorOperation: 'operator.operation',
  apiKeyCreated: 'api_key.created',
  // A key renamed or given other scopes: a delegation changed in place.
  apiKeyUpdated: 'api_key.updated',
  apiKeyRevoked: 'api_key.revoked',
  authenticationFailures: 'authentication.failures_exceeded',
} as const;

// The credential that performed the operation.
export const AUDIT_CREDENTIALS = [
  'admin_session',
  // An admin API key (ADR-024).
  'admin_key',
  'admin_token',
  'admin_secret',
  'operator',
  'api_key',
] as const;

export const AUDIT_RESULTS = ['success', 'failure'] as const;

// An audit write never holds a response for long (ADR-013 § 10): the database gives up waiting for a
// lock or running the statement, and the caller stops waiting shortly after. The audit is
// best-effort: an event lost in such a failure is logged, never silently.
export const AUDIT_LOCK_TIMEOUT_MS = 1000;
export const AUDIT_STATEMENT_TIMEOUT_MS = 2000;
export const AUDIT_RECORD_TIMEOUT_MS = 3000;

// The audit has its own small pool (ADR-013 § 10): a saturated business pool never delays it, and
// waiting for one of its connections is bounded (AUDIT_RECORD_TIMEOUT_MS). At most this many writes
// are admitted at once, started or waiting; beyond, the event is dropped and logged.
export const AUDIT_POOL_MAX = 1;
export const AUDIT_MAX_IN_FLIGHT = 8;
