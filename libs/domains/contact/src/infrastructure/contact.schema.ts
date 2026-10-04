import { index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { CONTACT_CONSTRAINTS } from './contact.constants.js';

// Private to the contact domain. Not tenant-owned (public landing visitors).
export const contactMessages = pgTable(
  'contact_messages',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    // Code of the topic whitelist at sending time; kept if the topic is removed later.
    topic: text('topic').notNull(),
    message: text('message').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [index(CONTACT_CONSTRAINTS.createdAtIndex).on(table.createdAt)],
);

// The instance's topic whitelist, managed through the admin API.
export const contactTopics = pgTable('contact_topics', {
  code: text('code').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});
