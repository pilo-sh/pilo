import { and, count, eq, sql } from 'drizzle-orm';
import type { Database, DatabaseTransaction } from '@pilo/database';
import type { AdminRoster, LockedAdmins } from '../application/admins.types.js';
import type { Admin } from '../domain/admin.js';
import { toAdmin, toAdminRow } from './admin-rows.js';
import { DEFAULT_APPLICATION_ID } from '@pilo/database';
import { ADMIN_ROSTER_LOCK, CURRENT_ADMIN_SETTING } from './admins.constants.js';
import {
  adminMemberships,
  admins,
  applicationGroupMemberships,
  inCurrentApplication,
} from './admins.schema.js';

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
    // An admin of the current application, with their role in it (#326).
    async findById(id: string): Promise<Admin | null> {
      const [row] = await tx
        .select({ admin: admins, role: adminMemberships.role })
        .from(admins)
        .innerJoin(
          adminMemberships,
          and(eq(adminMemberships.adminId, admins.id), inCurrentApplication),
        )
        .where(eq(admins.id, id));
      return row ? toAdmin({ ...row.admin, role: row.role }) : null;
    },
    // The current application's owners.
    async countOwners(): Promise<number> {
      const [row] = await tx
        .select({ owners: count() })
        .from(adminMemberships)
        .where(and(eq(adminMemberships.role, 'owner'), inCurrentApplication));
      return row?.owners ?? 0;
    },
    async saveRole(admin: Admin): Promise<void> {
      const { id, role, updatedAt } = toAdminRow(admin);
      // The admins column keeps the default application's role, for the previous release.
      await tx
        .update(admins)
        .set({
          updatedAt,
          role: sql`case when current_application_id() = ${DEFAULT_APPLICATION_ID} then ${role} else ${admins.role} end`,
        })
        .where(eq(admins.id, id));
      // The role in the current application (#326).
      await tx
        .update(adminMemberships)
        .set({ role })
        .where(and(eq(adminMemberships.adminId, id), inCurrentApplication));
    },
    // Out of the current application (#326); a person who administers no application any more
    // is removed, with their sessions.
    async remove(id: string): Promise<void> {
      await tx
        .delete(adminMemberships)
        .where(and(eq(adminMemberships.adminId, id), inCurrentApplication));
      await tx.execute(sql`select set_config(${CURRENT_ADMIN_SETTING}, ${id}, true)`);
      const [left] = await tx
        .select({ memberships: count() })
        .from(adminMemberships)
        .where(eq(adminMemberships.adminId, id));
      // Somebody who holds a role in a group stays: its roles would go with them (ADR-022 § 9).
      const [inGroups] = await tx
        .select({ memberships: count() })
        .from(applicationGroupMemberships)
        .where(eq(applicationGroupMemberships.adminId, id));
      if ((left?.memberships ?? 0) + (inGroups?.memberships ?? 0) === 0) {
        await tx.delete(admins).where(eq(admins.id, id));
      }
    },
  };
}
