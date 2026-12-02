import { sql } from 'drizzle-orm';
import { boolean, check, pgTable, smallint, text, timestamp } from 'drizzle-orm/pg-core';
import type { WebhookDisabledReason, WebhookEventType } from '../domain/webhooks.types.js';
import { WEBHOOKS_CONSTRAINTS, WEBHOOK_SETTINGS_ROW_ID } from './webhooks.constants.js';

// The endpoints the admin registers (ADR-018): instance configuration, not tenant data. The signing
// secret is encrypted by the application layer before it reaches this table.
export const webhookEndpoints = pgTable(
  'webhook_endpoints',
  {
    id: text('id').primaryKey(),
    url: text('url').notNull(),
    description: text('description'),
    eventTypes: text('event_types').array().$type<WebhookEventType[]>().notNull(),
    encryptedSecret: text('secret_encrypted').notNull(),
    enabled: boolean('enabled').notNull(),
    disabledReason: text('disabled_reason').$type<WebhookDisabledReason>(),
    failingSince: timestamp('failing_since', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      WEBHOOKS_CONSTRAINTS.disabledReasonCheck,
      sql`${table.disabledReason} is null or ${table.disabledReason} in ('MANUAL', 'FAILING')`,
    ),
  ],
);

// The instance's webhook settings: a single row.
export const webhookSettings = pgTable(
  'webhook_settings',
  {
    id: smallint('id').primaryKey().default(WEBHOOK_SETTINGS_ROW_ID),
    allowPrivateAddresses: boolean('allow_private_addresses').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      WEBHOOKS_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(WEBHOOK_SETTINGS_ROW_ID))}`,
    ),
  ],
);
