import type { DatabaseTransaction } from '@pilo/database';
import type { AdminRole } from '../domain/admins.types.js';
import type { adminApiKeys, adminMemberships, admins, adminSessions } from './admins.schema.js';

export type AdminRow = typeof admins.$inferSelect;
export type AdminSessionRow = typeof adminSessions.$inferSelect;
export type AdminKeyRow = typeof adminApiKeys.$inferSelect;
// A membership as written: its application is the current one (the column's default).
export type MembershipRow = Omit<typeof adminMemberships.$inferInsert, 'applicationId'>;

// An application a person administers, as it is read with the role that applies there.
export interface EffectiveApplicationRow {
  id: string;
  slug: string;
  name: string;
  role: AdminRole;
  createdAt: Date;
  // The application's group and the operator's id for it; null outside any group.
  groupId: string | null;
  group: string | null;
}

// Gives a new application its own copy of the built-in roles, in the transaction that creates it:
// the roles belong to another domain, reached through an apps/api bridge.
export interface ApplicationRoleSeeder {
  seed(tx: DatabaseTransaction, applicationId: string, now: Date): Promise<void>;
}

// Removes everything an application owns in every domain, in the transaction that deletes it:
// the rows of every table carrying its id and its queued jobs. Those belong to the other domains
// and to the job queue, reached through an apps/api bridge. Throws ApplicationPurgeBlockedError
// (@pilo/database) when rows it cannot reach are still referenced.
export interface ApplicationDataPurger {
  purge(tx: DatabaseTransaction, applicationId: string): Promise<PurgedApplicationData>;
}

export interface PurgedApplicationData {
  // Rows deleted from each table that held some, by table name.
  rows: Record<string, number>;
  jobs: number;
}

// An admin's own email address, for what the application tells them (#544).
export interface AdminContact {
  adminId: string;
  email: string;
}
