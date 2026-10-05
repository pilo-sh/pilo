import type { WebhookEventStatus } from '../domain/billing.types.js';
import type { WebhookEvent } from '../domain/webhook-event.js';
import { WEBHOOK_EVENTS_PAGE_SIZE } from './billing.constants.js';
import type { WebhookEventRepository } from './billing.types.js';

// Admin: the inbox, most recent first, e.g. the FAILED events.
export class ListWebhookEvents {
  constructor(private readonly events: WebhookEventRepository) {}

  execute(input: { status?: WebhookEventStatus }): Promise<WebhookEvent[]> {
    return this.events.list({ status: input.status, limit: WEBHOOK_EVENTS_PAGE_SIZE });
  }
}
