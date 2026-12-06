import type { DatabaseTransaction } from '@pilo/database';
import type { PostgresOrganizationActivityRecorder } from '@pilo/organizations';
import type { ProjectEvent, ProjectEventWriter } from '@pilo/projects';

// A project's creation and deletion go into the activity of its organization (ADR-021), in the
// projects domain's own transaction.
export class ProjectActivityEvents implements ProjectEventWriter {
  constructor(private readonly activity: PostgresOrganizationActivityRecorder) {}

  record(tx: DatabaseTransaction, events: ProjectEvent[]): Promise<void> {
    return this.activity.record(tx, events);
  }
}
