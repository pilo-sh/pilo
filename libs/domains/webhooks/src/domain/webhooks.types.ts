import type {
  WEBHOOK_ATTEMPT_ERRORS,
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_DISABLED_REASONS,
  WEBHOOK_EVENT_TYPES,
} from './webhooks.constants.js';

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];
export type WebhookDisabledReason = (typeof WEBHOOK_DISABLED_REASONS)[number];

export interface WebhookEndpointState {
  id: string;
  url: string;
  description: string | null;
  eventTypes: WebhookEventType[];
  // Encrypted with ENCRYPTION_KEY: signing needs the secret itself (ADR-018 § 2).
  encryptedSecret: string;
  enabled: boolean;
  disabledReason: WebhookDisabledReason | null;
  // Since when its deliveries keep failing; null when the last one succeeded.
  failingSince: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface WebhookEndpointChanges {
  url?: string;
  description?: string | null;
  eventTypes?: string[];
  enabled?: boolean;
}

export interface WebhookSettingsState {
  // A self-hosted developer testing on localhost allows private addresses (ADR-018 § 4).
  allowPrivateAddresses: boolean;
  updatedAt: Date | null;
}

export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];
export type WebhookAttemptError = (typeof WEBHOOK_ATTEMPT_ERRORS)[number];

// One thing that happened, written in the same transaction as the change (outbox).
export interface WebhookEventState {
  id: string;
  type: WebhookEventType;
  // Ids and the few routing fields; never personal data beyond ids, never secrets.
  data: Record<string, unknown>;
  occurredAt: Date;
}

// One event to one endpoint.
export interface WebhookDeliveryState {
  id: string;
  eventId: string;
  endpointId: string;
  status: WebhookDeliveryStatus;
  // Attempts since it was created or last resent.
  attempts: number;
  // When the next attempt is due; while an attempt runs, the end of its claim.
  nextAttemptAt: Date;
  lastAttemptAt: Date | null;
  createdAt: Date;
}

// The delivery log: no response body, ever.
export interface WebhookAttemptState {
  id: string;
  deliveryId: string;
  attemptedAt: Date;
  httpStatus: number | null;
  error: WebhookAttemptError | null;
  durationMs: number;
}

export interface WebhookAttemptOutcome {
  httpStatus: number | null;
  error: WebhookAttemptError | null;
  durationMs: number;
}
