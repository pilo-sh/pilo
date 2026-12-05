import type { DatabaseTransaction } from '@pilo/database';
import { activityEntryOf } from '../domain/organization-activity.js';
import type { ReportedEvent } from '../domain/organizations.types.js';
import { organizationActivity } from './organizations.schema.js';

// Records what happened to organizations (ADR-021) in the reporting domain's own transaction,
// reached through a bridge: a change that rolls back leaves no entry. Events the activity does
// not keep are skipped.
export class PostgresOrganizationActivityRecorder {
  async record(tx: DatabaseTransaction, events: ReportedEvent[]): Promise<void> {
    const entries = events.flatMap((event) => activityEntryOf(event) ?? []);
    if (entries.length > 0) {
      await tx.insert(organizationActivity).values(entries);
    }
  }
}
