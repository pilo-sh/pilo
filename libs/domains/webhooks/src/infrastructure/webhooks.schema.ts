import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  WEBHOOK_ATTEMPT_ERRORS,
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_EVENT_TYPES,
} from '../domain/webhooks.constants.js';
import type {
  WebhookAttemptError,
  WebhookDeliveryStatus,
  WebhookDisabledReason,
  WebhookEventType,
} from '../domain/webhooks.types.js';
import { WEBHOOKS_CONSTRAINTS, WEBHOOK_SETTINGS_ROW_ID } from './webhooks.constants.js';

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

// The endpoints the admin registers (ADR-018): instance configuration, not tenant data. The signing
// secret is encrypted by the application layer before it reaches this table.
export const webhookEndpoints = pgTable(
  'webhook_endpoints',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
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
    // The rows of the current application only (#324).
    pgPolicy('webhook_endpoints_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The instance's webhook settings: a single row.
export const webhookSettings = pgTable(
  'webhook_settings',
  {
    id: smallint('id').notNull().default(WEBHOOK_SETTINGS_ROW_ID),
    applicationId: applicationId(),
    allowPrivateAddresses: boolean('allow_private_addresses').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One row per application (#324).
    primaryKey({ name: 'webhook_settings_pk', columns: [table.applicationId, table.id] }),
    check(
      WEBHOOKS_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(WEBHOOK_SETTINGS_ROW_ID))}`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('webhook_settings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

const quoted = (values: readonly string[]) =>
  sql.raw(values.map((value) => `'${value}'`).join(', '));

// The outbox (ADR-018 § 3): written in the same transaction as the change it reports, fanned
// out by the worker, kept 30 days.
export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    type: text('type').$type<WebhookEventType>().notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
  },
  (table) => [
    check(
      WEBHOOKS_CONSTRAINTS.eventTypeCheck,
      sql`${table.type} in (${quoted(WEBHOOK_EVENT_TYPES)})`,
    ),
    index(WEBHOOKS_CONSTRAINTS.undispatchedIndex)
      .on(table.occurredAt)
      .where(sql`${table.dispatchedAt} is null`),
    index(WEBHOOKS_CONSTRAINTS.occurredIndex).on(table.occurredAt),
    // The rows of the current application only (#324).
    pgPolicy('webhook_events_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// One event to one endpoint.
export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    eventId: text('event_id')
      .notNull()
      .references(() => webhookEvents.id, { onDelete: 'cascade' }),
    endpointId: text('endpoint_id')
      .notNull()
      .references(() => webhookEndpoints.id, { onDelete: 'cascade' }),
    status: text('status').$type<WebhookDeliveryStatus>().notNull(),
    attempts: integer('attempts').notNull(),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull(),
    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      WEBHOOKS_CONSTRAINTS.deliveryStatusCheck,
      sql`${table.status} in (${quoted(WEBHOOK_DELIVERY_STATUSES)})`,
    ),
    uniqueIndex(WEBHOOKS_CONSTRAINTS.deliveryOnceIndex).on(table.eventId, table.endpointId),
    index(WEBHOOKS_CONSTRAINTS.deliveryEndpointIndex).on(table.endpointId, table.createdAt),
    index(WEBHOOKS_CONSTRAINTS.deliveryDueIndex)
      .on(table.nextAttemptAt)
      .where(sql`${table.status} = 'PENDING'`),
    // The rows of the current application only (#324).
    pgPolicy('webhook_deliveries_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The delivery log: time, HTTP status or error class, duration. No response body.
export const webhookDeliveryAttempts = pgTable(
  'webhook_delivery_attempts',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    deliveryId: text('delivery_id')
      .notNull()
      .references(() => webhookDeliveries.id, { onDelete: 'cascade' }),
    attemptedAt: timestamp('attempted_at', { withTimezone: true }).notNull(),
    httpStatus: integer('http_status'),
    error: text('error').$type<WebhookAttemptError>(),
    durationMs: integer('duration_ms').notNull(),
  },
  (table) => [
    check(
      WEBHOOKS_CONSTRAINTS.attemptErrorCheck,
      sql`${table.error} is null or ${table.error} in (${quoted(WEBHOOK_ATTEMPT_ERRORS)})`,
    ),
    index(WEBHOOKS_CONSTRAINTS.attemptDeliveryIndex).on(table.deliveryId, table.attemptedAt),
    // The rows of the current application only (#324).
    pgPolicy('webhook_delivery_attempts_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);
