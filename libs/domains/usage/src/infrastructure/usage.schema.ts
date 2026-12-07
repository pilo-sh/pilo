import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import {
  DEFAULT_RESERVATION_MAX_TTL_SECONDS,
  DEFAULT_RESERVATION_POLICY,
  DEFAULT_RESERVATION_TTL_SECONDS,
} from '../domain/usage.constants.js';
import type {
  RatedItem,
  RatingRule,
  ReservationPolicy,
  ReservationStatus,
} from '../domain/usage.types.js';
import {
  CROSS_TENANT_VALUE,
  NO_PROJECT,
  TENANT_SETTING_NAMES,
  USAGE_CONSTRAINTS,
  USAGE_POLICIES,
  USAGE_SETTINGS_ROW_ID,
} from './usage.constants.js';

// Private to the usage domain. Meters, sources, pricing versions and settings are instance
// data; what organizations consume is tenant-owned, with row level security forced in the
// migration.

const currentOrganization = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.organizationId}', true)`,
);
const crossTenant = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.crossTenant}', true) = '${CROSS_TENANT_VALUE}'`,
);
const micro = (name: string) => bigint(name, { mode: 'number' });
const tenantPolicy = (name: string, column: { name: string }) =>
  pgPolicy(name, {
    for: 'all',
    using: sql`${sql.identifier(column.name)} = ${currentOrganization}`,
  });

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

export const usageMeters = pgTable(
  'usage_meters',
  {
    key: text('key').notNull(),
    applicationId: applicationId(),
    unit: text('unit').notNull(),
    description: text('description'),
    active: boolean('active').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // Within each application (#324).
    primaryKey({ name: 'usage_meters_pk', columns: [table.applicationId, table.key] }),
    // The rows of the current application only (#324).
    pgPolicy('usage_meters_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const usageSources = pgTable(
  'usage_sources',
  {
    key: text('key').notNull(),
    applicationId: applicationId(),
    displayName: text('display_name').notNull(),
    active: boolean('active').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // Within each application (#324).
    primaryKey({ name: 'usage_sources_pk', columns: [table.applicationId, table.key] }),
    // The rows of the current application only (#324).
    pgPolicy('usage_sources_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The primary key on the API key enforces one source per key, whatever the application does.
// api_key_id references the api-keys domain by value only (no cross-domain foreign key).
export const usageSourceCredentials = pgTable(
  'usage_source_credentials',
  {
    apiKeyId: text('api_key_id').primaryKey(),
    applicationId: applicationId(),
    sourceKey: text('source_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index(USAGE_CONSTRAINTS.credentialSourceIndex).on(table.sourceKey),
    // A source of the same application (#324).
    foreignKey({
      name: 'usage_source_credentials_source_fk',
      columns: [table.applicationId, table.sourceKey],
      foreignColumns: [usageSources.applicationId, usageSources.key],
    }),
    // The rows of the current application only (#324).
    pgPolicy('usage_source_credentials_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const usagePricingVersions = pgTable(
  'usage_pricing_versions',
  {
    number: integer('number').notNull(),
    applicationId: applicationId(),
    rules: jsonb('rules').$type<RatingRule[]>().notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // Within each application (#324).
    primaryKey({ name: 'usage_pricing_versions_pk', columns: [table.applicationId, table.number] }),
    // The rows of the current application only (#324).
    pgPolicy('usage_pricing_versions_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const usageSettings = pgTable(
  'usage_settings',
  {
    id: smallint('id').notNull().default(USAGE_SETTINGS_ROW_ID),
    applicationId: applicationId(),
    unitName: text('unit_name').notNull(),
    // Defaults keep the rows written before reservations existed valid.
    reservationPolicy: text('reservation_policy')
      .$type<ReservationPolicy>()
      .notNull()
      .default(DEFAULT_RESERVATION_POLICY),
    debtLimitMicro: micro('debt_limit_micro').notNull().default(0),
    reservationDefaultTtlSeconds: integer('reservation_default_ttl_seconds')
      .notNull()
      .default(DEFAULT_RESERVATION_TTL_SECONDS),
    reservationMaxTtlSeconds: integer('reservation_max_ttl_seconds')
      .notNull()
      .default(DEFAULT_RESERVATION_MAX_TTL_SECONDS),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One row per application (#324).
    primaryKey({ name: 'usage_settings_pk', columns: [table.applicationId, table.id] }),
    check(
      USAGE_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(USAGE_SETTINGS_ROW_ID))}`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('usage_settings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const usageEvents = pgTable(
  'usage_events',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    // Organization id; no foreign key across domains.
    organizationId: text('organization_id').notNull(),
    source: text('source').notNull(),
    externalId: text('external_id').notNull(),
    projectId: text('project_id'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    items: jsonb('items').$type<RatedItem[]>().notNull(),
    pricingVersion: integer('pricing_version'),
    costMicro: micro('cost_micro').notNull(),
    payloadHash: text('payload_hash').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull(),
    reservationId: text('reservation_id'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(USAGE_CONSTRAINTS.uniqueEventSource).on(
      table.applicationId,
      table.source,
      table.externalId,
    ),
    index(USAGE_CONSTRAINTS.eventOrganizationIndex).on(table.organizationId, table.occurredAt),
    tenantPolicy(USAGE_POLICIES.events, table.organizationId),
    // Narrows the policies above to the current application (#324).
    pgPolicy('usage_events_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const usageDailyAggregates = pgTable(
  'usage_daily_aggregates',
  {
    organizationId: text('organization_id').notNull(),
    applicationId: applicationId(),
    day: date('day', { mode: 'string' }).notNull(),
    meter: text('meter').notNull(),
    projectKey: text('project_key').notNull().default(NO_PROJECT),
    quantityMicro: micro('quantity_micro').notNull(),
    costMicro: micro('cost_micro').notNull(),
    lines: integer('lines').notNull(),
  },
  (table) => [
    primaryKey({
      name: USAGE_CONSTRAINTS.aggregatePrimaryKey,
      columns: [table.organizationId, table.day, table.meter, table.projectKey],
    }),
    tenantPolicy(USAGE_POLICIES.aggregates, table.organizationId),
    pgPolicy(USAGE_POLICIES.aggregatesCrossTenantRead, {
      for: 'select',
      using: crossTenant,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('usage_daily_aggregates_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const usageAccounts = pgTable(
  'usage_accounts',
  {
    organizationId: text('organization_id').primaryKey(),
    applicationId: applicationId(),
    debtMicro: micro('debt_micro').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    tenantPolicy(USAGE_POLICIES.accounts, table.organizationId),
    // Narrows the policies above to the current application (#324).
    pgPolicy('usage_accounts_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const creditGrants = pgTable(
  'credit_grants',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    origin: text('origin').notNull(),
    allocationId: text('allocation_id'),
    reason: text('reason'),
    amountMicro: micro('amount_micro').notNull(),
    remainingMicro: micro('remaining_micro').notNull(),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (table) => [
    unique(USAGE_CONSTRAINTS.uniqueGrantAllocation).on(table.allocationId),
    index(USAGE_CONSTRAINTS.grantOrganizationIndex).on(table.organizationId),
    tenantPolicy(USAGE_POLICIES.grants, table.organizationId),
    // Narrows the policies above to the current application (#324).
    pgPolicy('credit_grants_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Authorizations, not ledger movements (docs/USAGE.md → Réservations). Idempotent per source,
// like usage events.
export const creditReservations = pgTable(
  'credit_reservations',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    sourceKey: text('source_key').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    payloadHash: text('payload_hash').notNull(),
    reference: text('reference'),
    amountMicro: micro('amount_micro').notNull(),
    consumedMicro: micro('consumed_micro').notNull(),
    status: text('status').$type<ReservationStatus>().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
  },
  (table) => [
    unique(USAGE_CONSTRAINTS.uniqueReservationKey).on(
      table.applicationId,
      table.sourceKey,
      table.idempotencyKey,
    ),
    index(USAGE_CONSTRAINTS.reservationOrganizationIndex).on(table.organizationId, table.status),
    tenantPolicy(USAGE_POLICIES.reservations, table.organizationId),
    // Narrows the policies above to the current application (#324).
    pgPolicy('credit_reservations_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Append-only.
export const creditLedger = pgTable(
  'credit_ledger',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    kind: text('kind').notNull(),
    amountMicro: micro('amount_micro').notNull(),
    grantId: text('grant_id'),
    usageEventId: text('usage_event_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index(USAGE_CONSTRAINTS.ledgerOrganizationIndex).on(table.organizationId, table.createdAt),
    tenantPolicy(USAGE_POLICIES.ledger, table.organizationId),
    // Narrows the policies above to the current application (#324).
    pgPolicy('credit_ledger_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);
