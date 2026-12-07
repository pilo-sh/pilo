import { withoutApplication } from '@pilo/database';
import { asc, count, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { WebhookEndpointRepository } from '../application/webhooks.types.js';
import { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import { webhookEndpoints } from './webhooks.schema.js';

export class PostgresWebhookEndpointRepository implements WebhookEndpointRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<WebhookEndpoint[]> {
    const rows = await this.db
      .select()
      .from(webhookEndpoints)
      .orderBy(asc(webhookEndpoints.createdAt), asc(webhookEndpoints.id));
    return rows.map((row) => WebhookEndpoint.restore(withoutApplication(row)));
  }

  async find(id: string): Promise<WebhookEndpoint | null> {
    const [row] = await this.db.select().from(webhookEndpoints).where(eq(webhookEndpoints.id, id));
    return row ? WebhookEndpoint.restore(withoutApplication(row)) : null;
  }

  async count(): Promise<number> {
    const [row] = await this.db.select({ value: count() }).from(webhookEndpoints);
    return row?.value ?? 0;
  }

  async save(endpoint: WebhookEndpoint): Promise<void> {
    const values = endpoint.toState();
    const { id: _id, createdAt: _createdAt, ...changes } = values;
    await this.db
      .insert(webhookEndpoints)
      .values(values)
      .onConflictDoUpdate({ target: webhookEndpoints.id, set: changes });
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(webhookEndpoints)
      .where(eq(webhookEndpoints.id, id))
      .returning({ id: webhookEndpoints.id });
    return deleted.length > 0;
  }
}
