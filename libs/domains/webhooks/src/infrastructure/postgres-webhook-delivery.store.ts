import { withoutApplication } from '@pilo/database';
import { and, asc, eq, inArray, isNull, lt, lte, sql } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type {
  LoadedWebhookDelivery,
  RecordedWebhookAttempt,
  WebhookDeliveryStore,
  WebhookDispatchStore,
  WebhookFanOut,
} from '../application/webhooks.types.js';
import { WebhookDelivery } from '../domain/webhook-delivery.js';
import { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import {
  webhookDeliveries,
  webhookDeliveryAttempts,
  webhookEndpoints,
  webhookEvents,
} from './webhooks.schema.js';

// The outbox and its deliveries. Several workers may run at once: events are locked (skip
// locked) while they are fanned out, deliveries are claimed before an attempt.
export class PostgresWebhookDeliveryStore implements WebhookDispatchStore, WebhookDeliveryStore {
  constructor(private readonly db: Database) {}

  dispatch(limit: number, fanOut: WebhookFanOut): Promise<number> {
    return this.db.transaction(async (tx) => {
      const events = await tx
        .select({
          id: webhookEvents.id,
          type: webhookEvents.type,
          data: webhookEvents.data,
          occurredAt: webhookEvents.occurredAt,
        })
        .from(webhookEvents)
        .where(isNull(webhookEvents.dispatchedAt))
        .orderBy(asc(webhookEvents.occurredAt), asc(webhookEvents.id))
        .limit(limit)
        .for('update', { skipLocked: true });
      if (events.length === 0) {
        return 0;
      }
      const endpoints = (
        await tx.select().from(webhookEndpoints).where(eq(webhookEndpoints.enabled, true))
      ).map((row) => WebhookEndpoint.restore(withoutApplication(row)));
      const deliveries = events.flatMap((event) =>
        fanOut(event, endpoints).map((delivery) => delivery.toState()),
      );
      if (deliveries.length > 0) {
        await tx.insert(webhookDeliveries).values(deliveries).onConflictDoNothing();
      }
      await tx
        .update(webhookEvents)
        .set({ dispatchedAt: sql`now()` })
        .where(
          inArray(
            webhookEvents.id,
            events.map((event) => event.id),
          ),
        );
      return events.length;
    });
  }

  claimDue(now: Date, until: Date, limit: number): Promise<string[]> {
    return this.db.transaction(async (tx) => {
      const due = await tx
        .select({ id: webhookDeliveries.id })
        .from(webhookDeliveries)
        .where(
          and(eq(webhookDeliveries.status, 'PENDING'), lte(webhookDeliveries.nextAttemptAt, now)),
        )
        .orderBy(asc(webhookDeliveries.nextAttemptAt))
        .limit(limit)
        .for('update', { skipLocked: true });
      const ids = due.map((row) => row.id);
      if (ids.length > 0) {
        await tx
          .update(webhookDeliveries)
          .set({ nextAttemptAt: until })
          .where(inArray(webhookDeliveries.id, ids));
      }
      return ids;
    });
  }

  async purge(before: Date): Promise<void> {
    await this.db.delete(webhookEvents).where(lt(webhookEvents.occurredAt, before));
  }

  async load(deliveryId: string): Promise<LoadedWebhookDelivery | null> {
    const [row] = await this.db
      .select({
        delivery: webhookDeliveries,
        event: {
          id: webhookEvents.id,
          type: webhookEvents.type,
          data: webhookEvents.data,
          occurredAt: webhookEvents.occurredAt,
        },
        endpoint: webhookEndpoints,
      })
      .from(webhookDeliveries)
      .innerJoin(webhookEvents, eq(webhookEvents.id, webhookDeliveries.eventId))
      .innerJoin(webhookEndpoints, eq(webhookEndpoints.id, webhookDeliveries.endpointId))
      .where(eq(webhookDeliveries.id, deliveryId));
    return row
      ? {
          delivery: WebhookDelivery.restore(withoutApplication(row.delivery)),
          event: row.event,
          endpoint: WebhookEndpoint.restore(withoutApplication(row.endpoint)),
        }
      : null;
  }

  async record(input: RecordedWebhookAttempt): Promise<void> {
    const { id, status, attempts, nextAttemptAt, lastAttemptAt } = input.delivery.toState();
    await this.db.transaction(async (tx) => {
      await tx
        .update(webhookDeliveries)
        .set({ status, attempts, nextAttemptAt, lastAttemptAt })
        .where(eq(webhookDeliveries.id, id));
      if (input.attempt) {
        await tx.insert(webhookDeliveryAttempts).values(input.attempt);
      }
      const endpoint = eq(webhookEndpoints.id, input.endpointId);
      if (input.succeeded === true) {
        await tx.update(webhookEndpoints).set({ failingSince: null }).where(endpoint);
      }
      if (input.succeeded === false) {
        // Targeted updates: an admin's change to the endpoint meanwhile is kept.
        await tx
          .update(webhookEndpoints)
          .set({ failingSince: sql`coalesce(${webhookEndpoints.failingSince}, ${input.now})` })
          .where(endpoint);
        await tx
          .update(webhookEndpoints)
          .set({ enabled: false, disabledReason: 'FAILING', updatedAt: input.now })
          .where(
            and(
              endpoint,
              eq(webhookEndpoints.enabled, true),
              lte(webhookEndpoints.failingSince, input.disableIfFailingSince),
            ),
          );
      }
    });
  }
}
