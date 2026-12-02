import { SecretDecryptionError } from '@pilo/encryption';
import type { JobDefinition } from '@pilo/jobs';
import type { DeliverWebhookJob } from './webhooks.types.js';

export const WEBHOOK_ENDPOINT_REPOSITORY = Symbol('WEBHOOK_ENDPOINT_REPOSITORY');
export const WEBHOOK_SETTINGS_REPOSITORY = Symbol('WEBHOOK_SETTINGS_REPOSITORY');
export const WEBHOOK_DISPATCH_STORE = Symbol('WEBHOOK_DISPATCH_STORE');
export const WEBHOOK_DELIVERY_STORE = Symbol('WEBHOOK_DELIVERY_STORE');
export const WEBHOOK_TRANSPORT = Symbol('WEBHOOK_TRANSPORT');
export const WEBHOOK_DELIVERY_LOG_STORE = Symbol('WEBHOOK_DELIVERY_LOG_STORE');

export const WEBHOOK_DELIVERY_LIST_LIMITS = { default: 50, max: 100 } as const;

// One attempt of one delivery (ADR-018 § 3). HTTP failures do not fail the job: the delivery
// schedules its own retries. A failed job (database down…) is retried briefly; past that, the
// tick claims the delivery again once its claim is over.
export const DELIVER_WEBHOOK_JOB: JobDefinition<DeliverWebhookJob> = {
  name: 'webhooks.deliver',
  retryLimit: 2,
  retryDelaySeconds: 30,
  retryBackoff: false,
  expireInSeconds: 60,
  retentionSeconds: 3_600,
  deleteAfterSeconds: 3_600,
  trustedErrors: [SecretDecryptionError],
};

// The worker's tick: dispatches the outbox, claims due deliveries, purges old events.
export const WEBHOOK_TICK_INTERVAL_MS = 10_000;
export const WEBHOOK_DISPATCH_BATCH = 100;
export const WEBHOOK_CLAIM_BATCH = 100;
// Longer than an attempt's timeout: one attempt at a time per delivery.
export const WEBHOOK_CLAIM_MS = 120_000;
