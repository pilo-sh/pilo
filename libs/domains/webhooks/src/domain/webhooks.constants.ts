// What Pilo may tell the customer's systems (ADR-018 § 2): the sales events of v1, then what
// happens to an organization's members and its deletion (#388), and the sessions that end
// (ADR-028 § 6). An endpoint subscribes to a list of
// these; there is no wildcard, so a type added later is not sent until the admin ticks it.
export const WEBHOOK_EVENT_TYPES = [
  'subscription.started',
  'subscription.renewed',
  'subscription.past_due',
  'subscription.canceled',
  'subscription.resumed',
  'subscription.ended',
  'subscription.changed',
  'purchase.completed',
  'purchase.refunded',
  'checkout.expired',
  'member.joined',
  'member.role_changed',
  'member.removed',
  'organization.deleted',
  'session.revoked',
] as const;

export const WEBHOOK_ENDPOINT_ID_PREFIX = 'whe';
// Why an endpoint receives nothing: the admin turned it off, or its deliveries kept failing
// (ADR-018 § 3).
export const WEBHOOK_DISABLED_REASONS = ['MANUAL', 'FAILING'] as const;

export const WEBHOOK_URL_MAX_LENGTH = 2048;
export const WEBHOOK_DESCRIPTION_MAX_LENGTH = 200;
export const WEBHOOK_ENDPOINTS_MAX = 20;

// Standard Webhooks signing secret: `whsec_` and the base64 of random bytes.
export const WEBHOOK_SECRET_PREFIX = 'whsec_';
export const WEBHOOK_SECRET_BYTES = 32;

// Delivery (ADR-018 § 3).
export const WEBHOOK_EVENT_ID_PREFIX = 'evt';
export const WEBHOOK_DELIVERY_ID_PREFIX = 'whd';
export const WEBHOOK_ATTEMPT_ID_PREFIX = 'wha';
export const WEBHOOK_DELIVERY_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED'] as const;
// Why an attempt got no HTTP answer. Response bodies are never kept. A delivery whose endpoint
// was turned off before its attempt fails without one.
export const WEBHOOK_ATTEMPT_ERRORS = [
  'ADDRESS_REFUSED',
  'UNRESOLVED',
  'TIMEOUT',
  'TLS_FAILED',
  'CONNECTION_FAILED',
] as const;
// Waits after each failed attempt: 9 attempts over about 2.8 days.
export const WEBHOOK_RETRY_DELAYS_SECONDS = [
  60, 300, 1_800, 7_200, 21_600, 43_200, 86_400, 86_400,
] as const;
export const WEBHOOK_ATTEMPT_TIMEOUT_MS = 10_000;
export const WEBHOOK_FAILING_DISABLE_AFTER_MS = 5 * 24 * 60 * 60 * 1000;
export const WEBHOOK_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const WEBHOOK_SIGNATURE_VERSION = 'v1';
export const MS_PER_SECOND = 1000;
export const HTTP_SUCCESS_MIN = 200;
export const HTTP_SUCCESS_MAX = 299;
