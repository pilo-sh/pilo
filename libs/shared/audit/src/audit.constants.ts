// Nest injection token of the AuditLog port.
export const AUDIT_LOG = Symbol('AUDIT_LOG');

export const AUDIT_EVENT_ID_PREFIX = 'aud';

// What happened (ADR-013 § 10). Admin operations use the generic one unless the route names a more
// precise event (a key creation is a durable delegation).
export const AUDIT_EVENTS = {
  adminOperation: 'admin.operation',
  apiKeyCreated: 'api_key.created',
  apiKeyRevoked: 'api_key.revoked',
  authenticationFailures: 'authentication.failures_exceeded',
} as const;

// The credential that performed the operation.
export const AUDIT_CREDENTIALS = ['admin_token', 'admin_secret', 'api_key'] as const;

export const AUDIT_RESULTS = ['success', 'failure'] as const;
