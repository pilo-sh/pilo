import { type Database, DEFAULT_APPLICATION_ID } from '@pilo/database';
import type { AdminApplication, AdminApplicationDirectory } from '../application/admins.types.js';
import { effectiveApplicationsOf } from './effective-applications.js';

// A person's applications, with the role that applies in each: read across applications under
// their own id (admin_memberships_own), never another person's, and from the group for a grouped
// application (ADR-022 § 9). The guard asks at each request, so a role changed or removed applies
// to the sessions already open.
export class PostgresAdminApplicationDirectory implements AdminApplicationDirectory {
  constructor(private readonly db: Database) {}

  listFor(adminId: string): Promise<AdminApplication[]> {
    return this.db.transaction(async (tx) => {
      const rows = await effectiveApplicationsOf(tx, adminId);
      return rows.map(({ id, slug, name, role }) => ({
        id,
        slug,
        name,
        role,
        isDefault: id === DEFAULT_APPLICATION_ID,
      }));
    });
  }
}
