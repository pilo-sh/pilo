import type { admins, adminSessions } from './admins.schema.js';

export type AdminRow = typeof admins.$inferSelect;
export type AdminSessionRow = typeof adminSessions.$inferSelect;
