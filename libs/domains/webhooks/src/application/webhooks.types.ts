import type { WebhookDelivery } from '../domain/webhook-delivery.js';
import type { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import type {
  WebhookAttemptOutcome,
  WebhookAttemptState,
  WebhookDeliveryState,
  WebhookDeliveryStatus,
  WebhookEventState,
  WebhookEventType,
  WebhookSettingsState,
} from '../domain/webhooks.types.js';

export type Clock = () => Date;

export interface WebhookEndpointRepository {
  // Oldest first.
  list(): Promise<WebhookEndpoint[]>;
  find(id: string): Promise<WebhookEndpoint | null>;
  count(): Promise<number>;
  save(endpoint: WebhookEndpoint): Promise<void>;
  // False when there was nothing to delete.
  delete(id: string): Promise<boolean>;
}

export interface WebhookSettingsRepository {
  get(): Promise<WebhookSettingsState>;
  save(settings: WebhookSettingsState): Promise<void>;
}

export interface CreateWebhookEndpointInput {
  url: string;
  description?: string | null;
  eventTypes: string[];
}

export interface UpdateWebhookEndpointInput {
  url?: string;
  description?: string | null;
  eventTypes?: string[];
  enabled?: boolean;
}

// The signing secret is returned here only: at creation and at rotation.
export interface WebhookEndpointWithSecret {
  endpoint: WebhookEndpoint;
  secret: string;
}

export interface DeliverWebhookJob {
  deliveryId: string;
  // The claim this job holds (ISO): a job whose claim was replaced does nothing.
  claimedUntil: string;
}

export type WebhookFanOut = (
  event: WebhookEventState,
  endpoints: WebhookEndpoint[],
) => WebhookDelivery[];

export interface WebhookDispatchStore {
  // Takes up to `limit` undispatched events (oldest first, locked), saves the deliveries
  // `fanOut` makes of them and marks them dispatched, in one transaction. Answers how many.
  dispatch(limit: number, fanOut: WebhookFanOut): Promise<number>;
  // Claims up to `limit` pending deliveries due at `now` until `until`. Answers their ids.
  claimDue(now: Date, until: Date, limit: number): Promise<string[]>;
  // Deletes the events that occurred before `before`, with their deliveries and attempts.
  purge(before: Date): Promise<void>;
}

export interface LoadedWebhookDelivery {
  delivery: WebhookDelivery;
  event: WebhookEventState;
  endpoint: WebhookEndpoint;
}

export interface RecordedWebhookAttempt {
  delivery: WebhookDelivery;
  endpointId: string;
  // Null when no request was sent (endpoint turned off).
  attempt: WebhookAttemptState | null;
  // Success clears the endpoint's failure record; failure starts it, and the endpoint is
  // disabled (FAILING) when it has been failing since before `disableIfFailingSince`.
  succeeded: boolean | null;
  now: Date;
  disableIfFailingSince: Date;
}

export interface WebhookDeliveryStore {
  load(deliveryId: string): Promise<LoadedWebhookDelivery | null>;
  // The delivery, its attempt and the endpoint's failure record, in one transaction.
  record(input: RecordedWebhookAttempt): Promise<void>;
}

export interface WebhookRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
  allowPrivateAddresses: boolean;
}

// Sends one request: resolves the host, refuses private addresses (unless allowed), follows
// no redirect, gives up after WEBHOOK_ATTEMPT_TIMEOUT_MS. Never throws for the network.
export interface WebhookTransport {
  send(request: WebhookRequest): Promise<WebhookAttemptOutcome>;
}

export interface WebhookDeliveryCriteria {
  endpointId: string;
  status?: WebhookDeliveryStatus;
  // A delivery id: the page starts after it.
  before?: string;
  limit: number;
}

export interface WebhookDeliverySummary {
  delivery: WebhookDeliveryState;
  eventType: WebhookEventType;
  occurredAt: Date;
  lastAttempt: Pick<WebhookAttemptState, 'httpStatus' | 'error'> | null;
}

export interface WebhookDeliveryPage {
  items: WebhookDeliverySummary[];
  // The cursor of the next page; null on the last one.
  next: string | null;
}

export interface WebhookDeliveryDetail {
  delivery: WebhookDeliveryState;
  event: WebhookEventState;
  // Oldest first.
  attempts: WebhookAttemptState[];
}

export interface WebhookResendPeriod {
  from: Date;
  to: Date;
}

export interface ListWebhookDeliveriesInput {
  status?: WebhookDeliveryStatus;
  before?: string;
  limit?: number;
}

// The delivery log the admin reads (ADR-018 § 3), kept as long as its event (30 days).
export interface WebhookDeliveryLogStore {
  // An endpoint's deliveries, newest first.
  list(criteria: WebhookDeliveryCriteria): Promise<WebhookDeliveryPage>;
  find(deliveryId: string): Promise<WebhookDeliveryDetail | null>;
  // Saves the resent delivery unless its status is no longer `from` (resent meanwhile).
  // False when it was not saved.
  resend(delivery: WebhookDelivery, from: WebhookDeliveryStatus): Promise<boolean>;
  // Resends an endpoint's FAILED deliveries created in [from, to). Answers how many.
  resendFailed(endpointId: string, period: WebhookResendPeriod, now: Date): Promise<number>;
}
