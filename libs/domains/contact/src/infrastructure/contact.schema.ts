import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  index,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { CONTACT_CONSTRAINTS, CONTACT_SETTINGS_ROW_ID } from './contact.constants.js';

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

// Private to the contact domain. Not tenant-owned (public landing visitors).
export const contactMessages = pgTable(
  'contact_messages',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    // Optional on the contact form.
    name: text('name'),
    email: text('email').notNull(),
    // Code of the topic whitelist at sending time; kept if the topic is removed later.
    topic: text('topic').notNull(),
    message: text('message').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index(CONTACT_CONSTRAINTS.createdAtIndex).on(table.createdAt),
    // The rows of the current application only (#324).
    pgPolicy('contact_messages_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The instance's topic whitelist, managed through the admin API.
export const contactTopics = pgTable(
  'contact_topics',
  {
    code: text('code').notNull(),
    applicationId: applicationId(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // Within each application (#324).
    primaryKey({ name: 'contact_topics_pk', columns: [table.applicationId, table.code] }),
    // The rows of the current application only (#324).
    pgPolicy('contact_topics_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The instance's contact settings: a single row.
export const contactSettings = pgTable(
  'contact_settings',
  {
    id: smallint('id').notNull().default(CONTACT_SETTINGS_ROW_ID),
    applicationId: applicationId(),
    notificationRecipients: text('notification_recipients').array().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One row per application (#324).
    primaryKey({ name: 'contact_settings_pk', columns: [table.applicationId, table.id] }),
    check(
      CONTACT_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(CONTACT_SETTINGS_ROW_ID))}`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('contact_settings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);
