// Public API of the webhooks domain (ADR-018): the API and worker modules, the outbox that
// emitting domains write through (from apps/*/bridges), and the event types.
export { WEBHOOK_EVENT_TYPES } from './domain/webhooks.constants.js';
export type { WebhookEventType } from './domain/webhooks.types.js';
export { PostgresWebhookOutbox } from './infrastructure/postgres-webhook-outbox.js';
export { PostgresWebhookEventFeed } from './infrastructure/postgres-webhook-event-feed.js';
export type {
  RecordedWebhookEvent,
  WebhookEventFeedQuery,
} from './infrastructure/webhooks.types.js';
export { WebhooksModule } from './webhooks.module.js';
export { WebhooksWorkerModule } from './webhooks-worker.module.js';
