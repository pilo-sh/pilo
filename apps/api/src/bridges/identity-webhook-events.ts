import type { DatabaseTransaction } from '@pilo/database';
import type { IdentityEventWriter, IdentityOutboundEvent } from '@pilo/identity';
import type { PostgresWebhookOutbox } from '@pilo/webhooks';

// The sessions that end (`session.revoked`, ADR-028 § 6) go into the webhooks outbox (ADR-018) in
// the identity domain's own transaction. They are about an account, not an organization.
export class IdentityWebhookEvents implements IdentityEventWriter {
  constructor(private readonly outbox: PostgresWebhookOutbox) {}

  async record(tx: DatabaseTransaction, events: IdentityOutboundEvent[]): Promise<void> {
    for (const event of events) {
      // In order, in the same transaction.
      // oxlint-disable-next-line no-await-in-loop
      await this.outbox.record(tx, event);
    }
  }
}
