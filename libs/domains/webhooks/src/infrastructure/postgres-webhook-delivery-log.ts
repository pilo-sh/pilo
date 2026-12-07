import { withoutApplication } from '@pilo/database';
import { and, asc, desc, eq, gte, lt, sql, type AnyColumn } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type {
  WebhookDeliveryCriteria,
  WebhookDeliveryDetail,
  WebhookDeliveryLogStore,
  WebhookDeliveryPage,
  WebhookResendPeriod,
} from '../application/webhooks.types.js';
import type { WebhookDelivery } from '../domain/webhook-delivery.js';
import type { WebhookAttemptError, WebhookDeliveryStatus } from '../domain/webhooks.types.js';
import { webhookDeliveries, webhookDeliveryAttempts, webhookEvents } from './webhooks.schema.js';

// The latest attempt of the delivery of the outer query.
function lastAttempt<T>(column: AnyColumn) {
  return sql<T | null>`(select ${column} from ${webhookDeliveryAttempts} where ${webhookDeliveryAttempts.deliveryId} = ${webhookDeliveries.id} order by ${webhookDeliveryAttempts.attemptedAt} desc, ${webhookDeliveryAttempts.id} desc limit 1)`;
}

// The delivery log the admin reads, and its resends. Delivery ids grow with time: the newest
// first is the greatest id first, and an id is the cursor.
export class PostgresWebhookDeliveryLog implements WebhookDeliveryLogStore {
  constructor(private readonly db: Database) {}

  async list(criteria: WebhookDeliveryCriteria): Promise<WebhookDeliveryPage> {
    const rows = await this.db
      .select({
        delivery: webhookDeliveries,
        eventType: webhookEvents.type,
        occurredAt: webhookEvents.occurredAt,
        attempted: sql<boolean>`exists (select 1 from ${webhookDeliveryAttempts} where ${webhookDeliveryAttempts.deliveryId} = ${webhookDeliveries.id})`,
        httpStatus: lastAttempt<number>(webhookDeliveryAttempts.httpStatus),
        error: lastAttempt<WebhookAttemptError>(webhookDeliveryAttempts.error),
      })
      .from(webhookDeliveries)
      .innerJoin(webhookEvents, eq(webhookEvents.id, webhookDeliveries.eventId))
      .where(
        and(
          eq(webhookDeliveries.endpointId, criteria.endpointId),
          criteria.status === undefined ? undefined : eq(webhookDeliveries.status, criteria.status),
          criteria.before === undefined ? undefined : lt(webhookDeliveries.id, criteria.before),
        ),
      )
      .orderBy(desc(webhookDeliveries.id))
      .limit(criteria.limit + 1);
    const page = rows.slice(0, criteria.limit);
    return {
      items: page.map((row) => ({
        delivery: withoutApplication(row.delivery),
        eventType: row.eventType,
        occurredAt: row.occurredAt,
        lastAttempt: row.attempted ? { httpStatus: row.httpStatus, error: row.error } : null,
      })),
      next: rows.length > criteria.limit ? page.at(-1)!.delivery.id : null,
    };
  }

  async find(deliveryId: string): Promise<WebhookDeliveryDetail | null> {
    const [row] = await this.db
      .select({
        delivery: webhookDeliveries,
        event: {
          id: webhookEvents.id,
          type: webhookEvents.type,
          data: webhookEvents.data,
          occurredAt: webhookEvents.occurredAt,
        },
      })
      .from(webhookDeliveries)
      .innerJoin(webhookEvents, eq(webhookEvents.id, webhookDeliveries.eventId))
      .where(eq(webhookDeliveries.id, deliveryId));
    if (!row) {
      return null;
    }
    const attempts = await this.db
      .select()
      .from(webhookDeliveryAttempts)
      .where(eq(webhookDeliveryAttempts.deliveryId, deliveryId))
      .orderBy(asc(webhookDeliveryAttempts.attemptedAt), asc(webhookDeliveryAttempts.id));
    return {
      ...row,
      delivery: withoutApplication(row.delivery),
      attempts: attempts.map(withoutApplication),
    };
  }

  async resendFailed(endpointId: string, period: WebhookResendPeriod, now: Date): Promise<number> {
    const resent = await this.db
      .update(webhookDeliveries)
      .set({ status: 'PENDING', attempts: 0, nextAttemptAt: now })
      .where(
        and(
          eq(webhookDeliveries.endpointId, endpointId),
          eq(webhookDeliveries.status, 'FAILED'),
          gte(webhookDeliveries.createdAt, period.from),
          lt(webhookDeliveries.createdAt, period.to),
        ),
      )
      .returning({ id: webhookDeliveries.id });
    return resent.length;
  }

  async resend(delivery: WebhookDelivery, from: WebhookDeliveryStatus): Promise<boolean> {
    const { id, status, attempts, nextAttemptAt } = delivery.toState();
    const updated = await this.db
      .update(webhookDeliveries)
      .set({ status, attempts, nextAttemptAt })
      .where(and(eq(webhookDeliveries.id, id), eq(webhookDeliveries.status, from)))
      .returning({ id: webhookDeliveries.id });
    return updated.length > 0;
  }
}
