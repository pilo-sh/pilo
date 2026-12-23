import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { AdminRepository } from '../application/admins.types.js';
import type { Admin } from '../domain/admin.js';
import { toAdmin, toAdminRow, toMembershipRow } from './admin-rows.js';
import {
  adminMemberships,
  admins,
  applicationGroupApplications,
  applicationGroupMemberships,
  inCurrentApplication,
  inCurrentApplicationGroup,
} from './admins.schema.js';
import { currentApplicationGrouped } from './postgres-current-application-grouping.js';

export class PostgresAdminRepository implements AdminRepository {
  constructor(private readonly db: Database) {}

  async hasAny(): Promise<boolean> {
    const rows = await this.db.select({ id: admins.id }).from(admins).limit(1);
    return rows.length > 0;
  }

  // The admins of the current application, with their role in it (#326): the people of its
  // group for a grouped application, with their role in the group (ADR-022 § 9).
  async list(): Promise<Admin[]> {
    if (await currentApplicationGrouped(this.db)) {
      const grouped = await this.db
        .select({ admin: admins, role: applicationGroupMemberships.role })
        .from(applicationGroupApplications)
        .innerJoin(
          applicationGroupMemberships,
          eq(applicationGroupMemberships.groupId, applicationGroupApplications.groupId),
        )
        .innerJoin(admins, eq(admins.id, applicationGroupMemberships.adminId))
        .where(inCurrentApplicationGroup)
        .orderBy(asc(admins.createdAt), asc(admins.id));
      return grouped.map(({ admin, role }) => toAdmin({ ...admin, role }));
    }
    const rows = await this.db
      .select({ admin: admins, role: adminMemberships.role })
      .from(admins)
      .innerJoin(
        adminMemberships,
        and(eq(adminMemberships.adminId, admins.id), inCurrentApplication),
      )
      .orderBy(asc(admins.createdAt), asc(admins.id));
    return rows.map(({ admin, role }) => toAdmin({ ...admin, role }));
  }

  // A new admin of the current application (#326).
  insert(admin: Admin): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(admins)
        .values(toAdminRow(admin))
        .onConflictDoNothing({ target: admins.email, where: isNull(admins.externalId) })
        .returning({ id: admins.id });
      if (inserted.length === 0) {
        return false;
      }
      await tx.insert(adminMemberships).values(toMembershipRow(admin));
      return true;
    });
  }

  async findById(id: string): Promise<Admin | null> {
    const [row] = await this.db.select().from(admins).where(eq(admins.id, id));
    return row ? toAdmin(row) : null;
  }

  // The admin who signs in with this email: never one the cloud operator manages, whose email
  // identifies nobody (ADR-022 § 4).
  async findByEmail(email: string): Promise<Admin | null> {
    const [row] = await this.db
      .select()
      .from(admins)
      .where(and(eq(admins.email, email), isNull(admins.externalId)));
    return row ? toAdmin(row) : null;
  }

  async recordSignIn(admin: Admin, checkedPasswordHash?: string): Promise<boolean> {
    const { id, lastSignedInAt, updatedAt } = toAdminRow(admin);
    const recorded = await this.db
      .update(admins)
      .set({ lastSignedInAt, updatedAt })
      .where(
        and(
          eq(admins.id, id),
          checkedPasswordHash === undefined
            ? undefined
            : eq(admins.passwordHash, checkedPasswordHash),
        ),
      )
      .returning({ id: admins.id });
    return recorded.length > 0;
  }

  async savePassword(admin: Admin): Promise<void> {
    const { id, passwordHash, updatedAt } = toAdminRow(admin);
    await this.db.update(admins).set({ passwordHash, updatedAt }).where(eq(admins.id, id));
  }
}
