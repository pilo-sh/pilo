import { integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

// One fixed-window counter per (rule, subject). Subjects are stored hashed: the table never
// holds raw IP or email addresses.
export const rateLimitCounters = pgTable('rate_limit_counters', {
  key: text('key').primaryKey(),
  windowStartedAt: timestamp('window_started_at', { withTimezone: true }).notNull(),
  hits: integer('hits').notNull(),
});
