import type { DatabaseTransaction } from '@pilo/database';
import { isOutboundEvent } from '../domain/organization-activity.js';
import type { ReportedEvent } from '../domain/organizations.types.js';
import type { OrganizationEventWriter } from './organizations.types.js';
import { PostgresOrganizationActivityRecorder } from './postgres-organization-activity-recorder.js';

// What happens to an organization and its members, written in the transaction of the change: the
// organization's activity (ADR-021 § 2) and, for the types sent outside, the outbox of the endpoints
// an admin registers (ADR-018 § 3). A change that rolls back leaves neither; a committed one has
// both.
export class PostgresOrganizationEvents {
  private readonly activity = new PostgresOrganizationActivityRecorder();

  constructor(private readonly outbound: OrganizationEventWriter) {}

  async record(tx: DatabaseTransaction, events: ReportedEvent[]): Promise<void> {
    await this.activity.record(tx, events);
    const sent = events.filter(isOutboundEvent);
    if (sent.length > 0) {
      await this.outbound.record(tx, sent);
    }
  }
}
