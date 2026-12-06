import type { DatabaseTransaction } from '@pilo/database';
import type { PostgresOrganizationActivityRecorder } from '@pilo/organizations';
import type { UsageEvent, UsageEventWriter } from '@pilo/usage';

// Credits granted to an organization go into its activity (ADR-021), in the usage domain's own
// transaction.
export class UsageActivityEvents implements UsageEventWriter {
  constructor(private readonly activity: PostgresOrganizationActivityRecorder) {}

  record(tx: DatabaseTransaction, events: UsageEvent[]): Promise<void> {
    return this.activity.record(tx, events);
  }
}
