import type { adminMemberships, admins, adminSessions } from './admins.schema.js';

export type AdminRow = typeof admins.$inferSelect;
export type AdminSessionRow = typeof adminSessions.$inferSelect;
// A membership as written: its application is the current one (the column's default).
export type MembershipRow = Omit<typeof adminMemberships.$inferInsert, 'applicationId'>;
