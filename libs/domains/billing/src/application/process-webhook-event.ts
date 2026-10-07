import { safeErrorMessage } from '@pilo-platform/redaction';
import type { WebhookEventKind } from '../domain/billing.types.js';
import type { WebhookEvent } from '../domain/webhook-event.js';
import { BILLING_TRUSTED_ERRORS } from './billing.constants.js';
import type { Clock, WebhookEventRepository } from './billing.types.js';

// Handles one inbox event in the worker, by Platform kind (never by provider event name).
// Handlers re-read the provider's current state, so an event received twice or out of order
// leads to the same result. Events without a handler are ignored, not failed.
export class ProcessWebhookEvent {
  constructor(
    private readonly events: WebhookEventRepository,
    private readonly handlers: Partial<
      Record<WebhookEventKind, (event: WebhookEvent) => Promise<void>>
    > = {},
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { webhookEventId: string }): Promise<void> {
    const event = await this.events.findById(input.webhookEventId);
    if (!event || event.isDone) {
      return;
    }
    const handler = event.kind ? this.handlers[event.kind] : undefined;
    try {
      if (handler) {
        await handler(event);
        event.processed(this.clock());
      } else {
        event.ignored(this.clock());
      }
    } catch (error) {
      // Stored as a diagnostic for the admin: never SQL, parameters, a provider's answer or a
      // secret (#70), so reduced before it reaches the event.
      event.failed(safeErrorMessage(error, { trusted: BILLING_TRUSTED_ERRORS }));
      await this.events.save(event);
      // The job retries with backoff.
      throw error;
    }
    await this.events.save(event);
  }
}
