import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { CONTACT_TOPICS } from '../domain/contact.constants.js';
import { CONTACT_CONSTRAINTS } from './contact.constants.js';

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
      CONTACT_CONSTRAINTS.topicCheck,
      sql`${table.topic} in (${sql.raw(CONTACT_TOPICS.map((topic) => `'${topic}'`).join(', '))})`,
    ),
    index(CONTACT_CONSTRAINTS.createdAtIndex).on(table.createdAt),
  ],
);
