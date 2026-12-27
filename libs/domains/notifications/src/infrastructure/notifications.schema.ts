import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { EMAIL_SETTINGS_ROW_ID, NOTIFICATIONS_CONSTRAINTS } from './notifications.constants.js';

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

// The instance's outgoing email settings: a single row. The SMTP password is encrypted by the
// application layer before it reaches this table.
export const emailSettings = pgTable(
  'email_settings',
  {
    id: smallint('id').notNull().default(EMAIL_SETTINGS_ROW_ID),
    applicationId: applicationId(),
    smtpHost: text('smtp_host').notNull(),
    smtpPort: integer('smtp_port').notNull(),
    smtpSecure: boolean('smtp_secure').notNull(),
    smtpUsername: text('smtp_username'),
    encryptedSmtpPassword: text('smtp_password_encrypted'),
    fromAddress: text('from_address').notNull(),
    fromName: text('from_name'),
    defaultLocale: text('default_locale').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One row per application (#324).
    primaryKey({ name: 'email_settings_pk', columns: [table.applicationId, table.id] }),
    check(
      NOTIFICATIONS_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(EMAIL_SETTINGS_ROW_ID))}`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('email_settings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Instance overrides of the built-in email templates.
export const emailTemplates = pgTable(
  'email_templates',
  {
    type: text('type').notNull(),
    applicationId: applicationId(),
    locale: text('locale').notNull(),
    subject: text('subject').notNull(),
    text: text('text_body').notNull(),
    html: text('html_body').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: NOTIFICATIONS_CONSTRAINTS.templatesPrimaryKey,
      columns: [table.applicationId, table.type, table.locale],
    }),
    // The rows of the current application only (#324).
    pgPolicy('email_templates_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The sales events each admin of the application is told about by email (#544). Admins live in
// another domain: referenced by id, without a foreign key; the worker writes only to those who
// still administer the application.
export const operatorNotificationPreferences = pgTable(
  'operator_notification_preferences',
  {
    applicationId: applicationId(),
    adminId: text('admin_id').notNull(),
    events: jsonb('events').$type<Record<string, boolean>>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: NOTIFICATIONS_CONSTRAINTS.operatorPreferencesPrimaryKey,
      columns: [table.applicationId, table.adminId],
    }),
    // The rows of the current application only (#324).
    pgPolicy('operator_notification_preferences_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Where the worker stopped reading the application's sales events (#544): one row per
// application.
export const operatorNotificationCursors = pgTable(
  'operator_notification_cursors',
  {
    applicationId: applicationId().primaryKey(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    eventId: text('event_id').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // The rows of the current application only (#324).
    pgPolicy('operator_notification_cursors_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);
