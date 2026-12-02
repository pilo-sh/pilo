// An endpoint as GET /v1/admin/webhooks/endpoints lists it (libs/domains/webhooks): never its
// signing secret.
export interface WebhookEndpoint {
  id: string;
  url: string;
  description: string | null;
  eventTypes: string[];
  enabled: boolean;
  // MANUAL: an admin turned it off; FAILING: its deliveries kept failing (ADR-018 § 3).
  disabledReason: WebhookDisabledReason | null;
  failingSince: string | null;
  createdAt: string;
  updatedAt: string;
}

export type WebhookDisabledReason = 'MANUAL' | 'FAILING';

// The answer to a creation or a rotation: the only time the signing secret is given.
export interface WebhookEndpointWithSecret extends WebhookEndpoint {
  secret: string;
}

export interface CreateWebhookEndpointInput {
  url: string;
  description: string | null;
  eventTypes: string[];
}

export interface UpdateWebhookEndpointInput {
  url?: string;
  description?: string | null;
  eventTypes?: string[];
  enabled?: boolean;
}

export interface WebhookSettings {
  allowPrivateAddresses: boolean;
  updatedAt: string | null;
}

// What an endpoint's badge says: receiving, turned off by an admin, or stopped after failures.
export type WebhookEndpointState = 'enabled' | 'disabled' | 'failing';

// The event types of one family (the part before the dot), in the API's order.
export interface WebhookEventGroup {
  id: string;
  types: string[];
}

// The endpoint sheet's fields, as typed.
export interface WebhookEndpointForm {
  url: string;
  description: string;
  eventTypes: string[];
}

// Why the console refuses a URL before sending it (the API checks again, and private hosts).
export type WebhookUrlProblem = 'invalid' | 'https' | 'credentials';

// A delivery of one event to one endpoint (libs/domains/webhooks, kept 30 days): PENDING while it
// is tried or waits for its next attempt, SUCCEEDED once answered with a 2xx, FAILED once every
// attempt failed or its endpoint was turned off.
export type WebhookDeliveryStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';

// The status filter above the deliveries: one status, or all of them.
export type WebhookDeliveryFilter = WebhookDeliveryStatus | 'all';

// Why an attempt got no HTTP answer; ENDPOINT_DISABLED when its endpoint was turned off first.
export type WebhookAttemptError =
  | 'ADDRESS_REFUSED'
  | 'UNRESOLVED'
  | 'TIMEOUT'
  | 'TLS_FAILED'
  | 'CONNECTION_FAILED'
  | 'ENDPOINT_DISABLED';

// What an attempt got: the endpoint's HTTP status, or why none came. Never the response body.
export interface WebhookAttemptResult {
  httpStatus: number | null;
  error: WebhookAttemptError | null;
}

export interface WebhookDelivery {
  id: string;
  endpointId: string;
  // Sent as the `webhook-id` header: the consumer deduplicates on it.
  eventId: string;
  eventType: string;
  occurredAt: string;
  status: WebhookDeliveryStatus;
  // Since it was created or last resent.
  attempts: number;
  nextAttemptAt: string | null;
  lastAttemptAt: string | null;
  lastAttempt: WebhookAttemptResult | null;
  createdAt: string;
}

export interface WebhookDeliveryPage {
  items: WebhookDelivery[];
  pageInfo: { nextCursor: string | null };
}

export interface WebhookAttempt extends WebhookAttemptResult {
  id: string;
  attemptedAt: string;
  durationMs: number;
}

// One delivery read alone: the body sent, and every attempt, oldest first.
export interface WebhookDeliveryDetail extends WebhookDelivery {
  payload: { type: string; timestamp: string; data: Record<string, unknown> };
  attemptLog: WebhookAttempt[];
}

// How an attempt reads in a list: an HTTP status and its tone, or an error code.
export type WebhookAttemptOutcome =
  | { kind: 'http'; status: number; ok: boolean }
  | { kind: 'error'; error: WebhookAttemptError };
