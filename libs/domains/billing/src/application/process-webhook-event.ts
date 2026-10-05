import type { WebhookEvent } from '../domain/webhook-event.js';
import type { Clock, WebhookEventRepository } from './billing.types.js';

// Handles one inbox event in the worker. Handlers re-read the provider's current state, so an
// event received twice or out of order leads to the same result. D1 has no handler: events
// are ignored, not failed. D2 onwards registers handlers by event type.
export class ProcessWebhookEvent {
  constructor(
    private readonly events: WebhookEventRepository,
    private readonly handlers: Record<string, (event: WebhookEvent) => Promise<void>> = {},
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { webhookEventId: string }): Promise<void> {
    const event = await this.events.findById(input.webhookEventId);
    if (!event || event.isDone) {
      return;
    }
    const handler = this.handlers[event.type];
    try {
      if (handler) {
        await handler(event);
        event.processed(this.clock());
      } else {
        event.ignored(this.clock());
      }
    } catch (error) {
      event.failed(error instanceof Error ? error.message : String(error));
      await this.events.save(event);
      // The job retries with backoff.
      throw error;
    }
    await this.events.save(event);
  }
}
