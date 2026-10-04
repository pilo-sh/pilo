import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

// Private to the contact domain. Not tenant-owned (public landing visitors).
export const contactMessages = pgTable(
  'contact_messages',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    topic: text('topic').notNull(),
    message: text('message').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      'contact_messages_topic_check',
      sql`${table.topic} in ('EARLY_ACCESS', 'PROJECT', 'PARTNERSHIP', 'PRESS', 'OTHER')`,
    ),
    index('contact_messages_created_at_idx').on(table.createdAt),
  ],
);
