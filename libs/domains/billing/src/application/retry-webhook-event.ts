import type { JobQueue } from '@pilo/jobs';
import type { WebhookEvent } from '../domain/webhook-event.js';
import { WebhookEventNotFailedError, WebhookEventNotFoundError } from '../domain/errors.js';
import { PROCESS_WEBHOOK_EVENT_JOB } from './billing.constants.js';
import type { WebhookEventRepository } from './billing.types.js';

// Admin: queues a failed inbox event again once its cause is fixed (#469), for an event the
// provider no longer resends. Processing re-reads the provider's state, so a replay is safe.
export class RetryWebhookEvent {
  constructor(private readonly deps: { events: WebhookEventRepository; queue: JobQueue }) {}

  async execute(input: { webhookEventId: string }): Promise<WebhookEvent> {
    const event = await this.deps.events.findById(input.webhookEventId);
    if (!event) {
      throw new WebhookEventNotFoundError();
    }
    if (!event.isFailed) {
      throw new WebhookEventNotFailedError();
    }
    await this.deps.queue.enqueue(PROCESS_WEBHOOK_EVENT_JOB, { webhookEventId: event.id });
    return event;
  }
}
