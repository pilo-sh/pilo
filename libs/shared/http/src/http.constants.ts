import type { SchemaObject } from '@nestjs/swagger';

// The customer's backend calls Platform server to server: the TCP peer is that backend, not the
// visitor. It forwards the visitor's address in this header, trusted only because the request
// carries a valid API key (apps/api InstanceAuthGuard).
export const CLIENT_IP_HEADER = 'x-client-ip';
export const CLIENT_IP_EXAMPLE = '203.0.113.7';

// Session token of the signed-in person the caller acts for (identity domain). Sent with the
// API key: the API key authenticates the caller, the session token the person.
export const SESSION_TOKEN_HEADER = 'x-session-token';

// Where the instance guard leaves the id of the API key that authenticated a runtime request
// (Express response locals).
export const API_KEY_ID_LOCAL = 'apiKeyId';

export const HTTP_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  apiKeyRequired: 'API_KEY_REQUIRED',
  clientIpRequired: 'CLIENT_IP_REQUIRED',
  sessionRequired: 'SESSION_REQUIRED',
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
        'Optional machine-readable context: `remainingAttempts`, `retryAfter` (seconds), `fields` (invalid inputs).',
    },
  },
  example: {
    code: 'INVALID_REQUEST',
    message: 'Invalid request: email: Invalid email address',
    requestId: 'req_01jabc',
  },
};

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

// Who may call a route (ADR-007). Routes without metadata are runtime routes.
export const ROUTE_AUDIENCE_METADATA = 'platform:route-audience';
export const ADMIN_SECURITY_SCHEME = 'admin-secret';
export const API_KEY_SECURITY_SCHEME = 'api-key';
