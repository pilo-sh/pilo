// Public API of the webhooks domain (ADR-018): the module, and the event types other domains emit.
export { isPrivateAddress } from './domain/endpoint-url.js';
export { WEBHOOK_EVENT_TYPES } from './domain/webhooks.constants.js';
export type { WebhookEventType } from './domain/webhooks.types.js';
export { WebhooksModule } from './webhooks.module.js';
