import type { WebhookDelivery } from '../domain/webhook-delivery.js';
import type { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import type {
  WebhookAttemptOutcome,
  WebhookAttemptState,
  WebhookEventState,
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
