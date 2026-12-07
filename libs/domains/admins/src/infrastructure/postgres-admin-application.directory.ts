import { asc, eq, sql } from 'drizzle-orm';
import { applications, type Database, DEFAULT_APPLICATION_ID } from '@pilo/database';
import type { AdminApplication, AdminApplicationDirectory } from '../application/admins.types.js';
import { CURRENT_ADMIN_SETTING } from './admins.constants.js';
import { adminMemberships } from './admins.schema.js';

// A person's memberships are read across applications under their own id
// (admin_memberships_own), never another person's.
export class PostgresAdminApplicationDirectory implements AdminApplicationDirectory {
  constructor(private readonly db: Database) {}

  listFor(adminId: string): Promise<AdminApplication[]> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config(${CURRENT_ADMIN_SETTING}, ${adminId}, true)`);
      const rows = await tx
        .select({
          id: applications.id,
          slug: applications.slug,
          name: applications.name,
          role: adminMemberships.role,
        })
        .from(adminMemberships)
        .innerJoin(applications, eq(applications.id, adminMemberships.applicationId))
        .where(eq(adminMemberships.adminId, adminId))
        .orderBy(asc(applications.name), asc(applications.id));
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
