import type { Database, DatabaseTransaction } from '@pilo/database';
import { generateId } from '@pilo/ids';
import { createWebhookEvent } from '../domain/webhook-event.js';
import { WEBHOOK_EVENT_ID_PREFIX } from '../domain/webhooks.constants.js';
import { webhookEvents } from './webhooks.schema.js';

// Writes an event in the emitting domain's own transaction (ADR-018 § 3): a change that rolls
// back emits nothing, a committed one cannot lose its event. The worker delivers it.
export class PostgresWebhookOutbox {
  async record(
    executor: Database | DatabaseTransaction,
    input: { type: string; data: Record<string, unknown>; occurredAt: Date },
  ): Promise<string> {
    const event = createWebhookEvent({
      id: generateId(WEBHOOK_EVENT_ID_PREFIX, input.occurredAt.getTime()),
      ...input,
    });
    await executor.insert(webhookEvents).values(event);
    return event.id;
  }
}
