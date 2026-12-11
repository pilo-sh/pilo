// The admin operations the MCP server's tools call: a curated subset of the generated list
// (generated/admin-operations.constants.ts). The client refuses any other one before a request,
// so no tool can reach the operator API, a route about the instance as a whole, admins, API key
// creation or revocation, account deletion or sign-in, whatever its inputs.
export const ALLOWED_OPERATIONS = [
  // Read
  'GET /v1/admin/catalog/products',
  'GET /v1/admin/catalog/products/{key}',
  'GET /v1/admin/billing/provider',
  'GET /v1/admin/billing/tax',
  'GET /v1/admin/billing/prices',
  'GET /v1/admin/organizations',
  'GET /v1/admin/organizations/{id}',
  'GET /v1/admin/organizations/{id}/members',
  'GET /v1/admin/accounts',
  'GET /v1/admin/sales/subscriptions',
  'GET /v1/admin/sales/purchases',
  'GET /v1/admin/analytics',
  'GET /v1/admin/webhooks/endpoints',
  'GET /v1/admin/webhooks/endpoints/{id}/deliveries',
  'GET /v1/admin/webhooks/deliveries/{id}',
  'GET /v1/admin/api-keys',
  // Write (only registered with PILO_MCP_ALLOW_WRITES)
  'POST /v1/admin/catalog/products',
  'PATCH /v1/admin/catalog/products/{key}',
  'POST /v1/admin/catalog/products/{key}/prices',
  'PATCH /v1/admin/catalog/prices/{id}',
  'POST /v1/admin/billing/prices/publish',
  'POST /v1/admin/billing/prices/{catalogPriceId}/publish',
  'PUT /v1/admin/billing/tax',
  'POST /v1/admin/webhooks/endpoints',
  'POST /v1/admin/webhooks/deliveries/{id}/resend',
] as const;

export const JSON_TYPE = 'application/json';
export const REQUEST_ID_HEADER = 'x-request-id';
export const DEFAULT_TIMEOUT_MS = 30_000;
// What a refused answer that is not Pilo's envelope is (a proxy's error page).
export const UNKNOWN_ERROR_CODE = 'UNKNOWN_ERROR';
// Nothing answered: DNS, connection, TLS, timeout.
export const CONNECTION_ERROR_CODE = 'CONNECTION_FAILED';
// Longest error message passed on to the assistant.
export const MAX_ERROR_MESSAGE_LENGTH = 300;
export const REDACTED = '[redacted]';
