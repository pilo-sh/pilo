// What Pilo may tell the customer's systems (ADR-018 § 2): the sales events of v1, then what
// happens to an organization's members and its deletion (#388). An endpoint subscribes to a list of
// these; there is no wildcard, so a type added later is not sent until the admin ticks it.
export const WEBHOOK_EVENT_TYPES = [
  'subscription.started',
  'subscription.renewed',
  'subscription.past_due',
  'subscription.canceled',
  'subscription.ended',
  'subscription.changed',
  'purchase.completed',
  'purchase.refunded',
  'checkout.expired',
  'member.joined',
  'member.role_changed',
  'member.removed',
  'organization.deleted',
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

// Host names that always mean the instance's own network.
export const PRIVATE_HOST_NAMES = ['localhost'] as const;
export const PRIVATE_HOST_SUFFIXES = ['.localhost', '.local', '.internal'] as const;

// IPv4 ranges an endpoint may never point to (SSRF, ADR-018 § 4), as [first octets, prefix length]:
// unspecified, private, carrier-grade NAT, loopback, link-local (cloud metadata), IETF protocol
// assignments, benchmarking, multicast and reserved.
export const PRIVATE_IPV4_RANGES: readonly (readonly [string, number])[] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

export const IPV4_BITS = 32;
export const IPV6_GROUPS = 8;
export const HEX_RADIX = 16;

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
