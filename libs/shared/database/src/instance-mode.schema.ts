import { sql } from 'drizzle-orm';
import { boolean, check, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

// Who runs the instance (ADR-022 § 8), as its API last said it: at most one row, written by the
// API each time it starts and read by the worker, which never decides it alone (#401). Not in
// `instance_identity`: that row exists only with an INSTANCE_ID and never changes, while every
// instance has a mode and an instance may become operated.
export const instanceMode = pgTable(
  'instance_mode',
  {
    singleton: boolean('singleton').primaryKey().default(true),
    mode: text('mode').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('instance_mode_singleton', sql`${table.singleton}`),
    check('instance_mode_known', sql`${table.mode} in ('self-hosted', 'operated')`),
  ],
);
