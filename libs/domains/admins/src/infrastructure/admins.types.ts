import type { DatabaseTransaction } from '@pilo/database';
import type { adminMemberships, admins, adminSessions } from './admins.schema.js';

export type AdminRow = typeof admins.$inferSelect;
export type AdminSessionRow = typeof adminSessions.$inferSelect;
// A membership as written: its application is the current one (the column's default).
export type MembershipRow = Omit<typeof adminMemberships.$inferInsert, 'applicationId'>;

// Gives a new application its own copy of the built-in roles, in the transaction that creates it:
// the roles belong to another domain, reached through an apps/api bridge.
export interface ApplicationRoleSeeder {
  seed(tx: DatabaseTransaction, applicationId: string, now: Date): Promise<void>;
}
