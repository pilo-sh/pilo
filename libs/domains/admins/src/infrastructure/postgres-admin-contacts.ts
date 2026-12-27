import { and, inArray, isNull, sql } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import { effectiveApplicationsOf } from './effective-applications.js';
import { admins } from './admins.schema.js';
import type { AdminContact } from './admins.types.js';

// The email addresses of the admins who still administer the current application, among some
// (#544): a removed admin, or one without a role there any more, is left out. So is an admin the
// cloud operator manages: its email is only a display copy, never proven to be theirs (ADR-022
// § 4).
export class PostgresAdminContacts {
  constructor(private readonly db: Database) {}

  async of(adminIds: string[]): Promise<AdminContact[]> {
    if (adminIds.length === 0) {
      return [];
    }
    return this.db.transaction(async (tx) => {
      const {
        rows: [current],
      } = await tx.execute<{ id: string | null }>(sql`select current_application_id() as id`);
      const rows = await tx
        .select({ adminId: admins.id, email: admins.email })
        .from(admins)
        .where(and(inArray(admins.id, adminIds), isNull(admins.externalId)))
        .orderBy(admins.id);
      const contacts: AdminContact[] = [];
      for (const row of rows) {
        // One admin after the other, in this transaction.
        // oxlint-disable-next-line no-await-in-loop
        const applications = await effectiveApplicationsOf(tx, row.adminId);
        if (applications.some((application) => application.id === current?.id)) {
          contacts.push(row);
        }
      }
      return contacts;
    });
  }
}
