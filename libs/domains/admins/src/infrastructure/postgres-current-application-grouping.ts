import type { Database, DatabaseExecutor } from '@pilo/database';
import type { CurrentApplicationGrouping } from '../application/admins.types.js';
import { applicationGroupApplications, inCurrentApplicationGroup } from './admins.schema.js';

// Whether the application the request names belongs to a group (ADR-022 § 9).
export async function currentApplicationGrouped(db: DatabaseExecutor): Promise<boolean> {
  const rows = await db
    .select({ groupId: applicationGroupApplications.groupId })
    .from(applicationGroupApplications)
    .where(inCurrentApplicationGroup);
  return rows.length > 0;
}

export class PostgresCurrentApplicationGrouping implements CurrentApplicationGrouping {
  constructor(private readonly db: Database) {}

  isGrouped(): Promise<boolean> {
    return currentApplicationGrouped(this.db);
  }
}
