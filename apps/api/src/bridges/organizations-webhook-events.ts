import type { DatabaseTransaction } from '@pilo/database';
import type { OrganizationEventWriter, OrganizationReportedEvent } from '@pilo/organizations';
import type { PostgresWebhookOutbox } from '@pilo/webhooks';

// What happens to an organization's members, and its deletion, go into the webhooks outbox
// (ADR-018 §§ 2–3) in the organizations domain's own transaction. The domain writes its activity
// itself (ADR-021).
export class OrganizationsWebhookEvents implements OrganizationEventWriter {
  constructor(private readonly outbox: PostgresWebhookOutbox) {}

  async record(tx: DatabaseTransaction, events: OrganizationReportedEvent[]): Promise<void> {
    for (const event of events) {
      // In order, in the same transaction.
      // oxlint-disable-next-line no-await-in-loop
      await this.outbox.record(tx, event);
    }
  }
}
