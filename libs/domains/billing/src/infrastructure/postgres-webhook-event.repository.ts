import { withoutApplication } from '@pilo/database';
import { and, desc, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { WebhookEventRepository } from '../application/billing.types.js';
import type { WebhookEventStatus } from '../domain/billing.types.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import { billingWebhookEvents } from './billing.schema.js';

export class PostgresWebhookEventRepository implements WebhookEventRepository {
  constructor(private readonly db: Database) {}

  async insert(event: WebhookEvent): Promise<'saved' | 'duplicate'> {
    const inserted = await this.db
      .insert(billingWebhookEvents)
      .values(event.toState())
      .onConflictDoNothing()
      .returning({ id: billingWebhookEvents.id });
    return inserted.length > 0 ? 'saved' : 'duplicate';
  }

  async findById(id: string): Promise<WebhookEvent | null> {
    const [row] = await this.db
      .select()
      .from(billingWebhookEvents)
      .where(eq(billingWebhookEvents.id, id));
    return row ? WebhookEvent.restore(withoutApplication(row)) : null;
  }

  async findByExternalId(
    providerConfigurationId: string,
    externalEventId: string,
  ): Promise<WebhookEvent | null> {
    const [row] = await this.db
      .select()
      .from(billingWebhookEvents)
      .where(
        and(
          eq(billingWebhookEvents.providerConfigurationId, providerConfigurationId),
          eq(billingWebhookEvents.externalEventId, externalEventId),
        ),
      );
    return row ? WebhookEvent.restore(withoutApplication(row)) : null;
  }

  async save(event: WebhookEvent): Promise<void> {
    const { id, ...state } = event.toState();
    await this.db.update(billingWebhookEvents).set(state).where(eq(billingWebhookEvents.id, id));
  }

  async list(filter: { status?: WebhookEventStatus; limit: number }): Promise<WebhookEvent[]> {
    const rows = await this.db
      .select()
      .from(billingWebhookEvents)
      .where(
        filter.status === undefined ? undefined : eq(billingWebhookEvents.status, filter.status),
      )
      .orderBy(desc(billingWebhookEvents.receivedAt))
      .limit(filter.limit);
    return rows.map((row) => WebhookEvent.restore(withoutApplication(row)));
  }
}
