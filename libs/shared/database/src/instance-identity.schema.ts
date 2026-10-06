import { sql } from 'drizzle-orm';
import { boolean, check, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

// The instance's identity (ADR-013 § 3): at most one row, written once by the migration job.
export const instanceIdentity = pgTable(
  'instance_identity',
  {
    singleton: boolean('singleton').primaryKey().default(true),
    instanceId: text('instance_id').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('instance_identity_singleton', sql`${table.singleton}`)],
);
