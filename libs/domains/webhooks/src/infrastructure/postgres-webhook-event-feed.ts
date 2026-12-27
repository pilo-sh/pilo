import { and, asc, gt, inArray, lt, or, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { WebhookEventType } from '../domain/webhooks.types.js';
import type { RecordedWebhookEvent, WebhookEventFeedQuery } from './webhooks.types.js';
import { webhookEvents } from './webhooks.schema.js';

// The application's outbox read in order by another reader than the endpoints' dispatch (the
// admins' sales emails, #544, through a bridge): it reads only, and never marks an event. Events
// stay as long as the outbox keeps them (WEBHOOK_RETENTION_MS).
export class PostgresWebhookEventFeed {
  constructor(private readonly db: Database) {}

  async after(query: WebhookEventFeedQuery): Promise<RecordedWebhookEvent[]> {
    const { cursor, types, until, limit } = query;
    if (types.length === 0) {
      return [];
    }
    return this.db
      .select({
        id: webhookEvents.id,
        type: webhookEvents.type,
        data: webhookEvents.data,
        occurredAt: webhookEvents.occurredAt,
      })
      .from(webhookEvents)
      .where(
        and(
          inArray(webhookEvents.type, types as WebhookEventType[]),
          lt(webhookEvents.occurredAt, until),
          or(
            gt(webhookEvents.occurredAt, cursor.occurredAt),
            and(
              eq(webhookEvents.occurredAt, cursor.occurredAt),
              gt(webhookEvents.id, cursor.eventId),
            ),
          ),
        ),
      )
      .orderBy(asc(webhookEvents.occurredAt), asc(webhookEvents.id))
      .limit(limit);
  }
}
