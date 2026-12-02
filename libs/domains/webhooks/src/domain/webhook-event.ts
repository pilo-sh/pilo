import { WebhooksInvalidError } from './errors.js';
import { WEBHOOK_EVENT_TYPES } from './webhooks.constants.js';
import type { WebhookEventState, WebhookEventType } from './webhooks.types.js';

// An event as an emitting domain describes it; refused when its type is not in the catalog.
export function createWebhookEvent(input: {
  id: string;
  type: string;
  data: Record<string, unknown>;
  occurredAt: Date;
}): WebhookEventState {
  if (!(WEBHOOK_EVENT_TYPES as readonly string[]).includes(input.type)) {
    throw new WebhooksInvalidError(`Unknown event type: ${input.type}`, 'type');
  }
  return { ...input, type: input.type as WebhookEventType };
}

// The body sent to every endpoint, in the Standard Webhooks shape.
export function webhookPayload(event: WebhookEventState): string {
  return JSON.stringify({
    type: event.type,
    timestamp: event.occurredAt.toISOString(),
    data: event.data,
  });
}
