import { and, count, eq, sql } from 'drizzle-orm';
import type { Database, DatabaseTransaction } from '@pilo/database';
import type { AdminRoster, LockedAdmins } from '../application/admins.types.js';
import type { Admin } from '../domain/admin.js';
import { toAdmin, toAdminRow } from './admin-rows.js';
import { ADMIN_ROSTER_LOCK } from './admins.constants.js';
import { adminMemberships, admins } from './admins.schema.js';

// Role changes and removals in one transaction under an advisory lock: what the work reads of the
// owners stays true until it commits.
export class PostgresAdminRoster implements AdminRoster {
  constructor(private readonly db: Database) {}

  locked<T>(work: (admins: LockedAdmins) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ADMIN_ROSTER_LOCK}))`);
      return work(lockedAdmins(tx));
    });
  }
}

function lockedAdmins(tx: DatabaseTransaction): LockedAdmins {
  return {
    async findById(id: string): Promise<Admin | null> {
      const [row] = await tx.select().from(admins).where(eq(admins.id, id));
      return row ? toAdmin(row) : null;
    },
    async countOwners(): Promise<number> {
      const [row] = await tx
        .select({ owners: count() })
        .from(admins)
        .where(eq(admins.role, 'owner'));
      return row?.owners ?? 0;
    },
    async save(admin: Admin): Promise<void> {
      const { id, ...values } = toAdminRow(admin);
      await tx.update(admins).set(values).where(eq(admins.id, id));
      // The role in the current application follows (#326); the admins column stays written for
      // the previous release, which reads it.
      await tx
        .update(adminMemberships)
        .set({ role: values.role })
        .where(
          and(
            eq(adminMemberships.adminId, id),
            eq(adminMemberships.applicationId, sql`current_application_id()`),
          ),
        );
    },
    async remove(id: string): Promise<void> {
      await tx.delete(admins).where(eq(admins.id, id));
    },
  };
}
