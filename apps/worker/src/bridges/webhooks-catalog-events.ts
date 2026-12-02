import type { CatalogEvent, CatalogEventWriter } from '@pilo/catalog';
import type { DatabaseTransaction } from '@pilo/database';
import type { PostgresWebhookOutbox } from '@pilo/webhooks';

// The catalog's events go into the webhooks outbox, in the catalog's own transaction (ADR-018).
export class WebhooksCatalogEvents implements CatalogEventWriter {
  constructor(private readonly outbox: PostgresWebhookOutbox) {}

  async record(tx: DatabaseTransaction, events: CatalogEvent[]): Promise<void> {
    for (const event of events) {
      // In order, in the same transaction.
      // oxlint-disable-next-line no-await-in-loop
      await this.outbox.record(tx, event);
    }
  }
}
