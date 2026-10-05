import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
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
import type { RatedItem, RatingRule } from '../domain/usage.types.js';
import {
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
const micro = (name: string) => bigint(name, { mode: 'number' });
const tenantPolicy = (name: string, column: { name: string }) =>
  pgPolicy(name, {
    for: 'all',
    using: sql`${sql.identifier(column.name)} = ${currentOrganization}`,
  });

export const usageMeters = pgTable('usage_meters', {
  key: text('key').primaryKey(),
  unit: text('unit').notNull(),
  description: text('description'),
  active: boolean('active').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
});

export const usageSources = pgTable('usage_sources', {
  key: text('key').primaryKey(),
  displayName: text('display_name').notNull(),
  active: boolean('active').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
});

// The primary key on the API key enforces one source per key, whatever the application does.
// api_key_id references the api-keys domain by value only (no cross-domain foreign key).
export const usageSourceCredentials = pgTable(
  'usage_source_credentials',
  {
    apiKeyId: text('api_key_id').primaryKey(),
    sourceKey: text('source_key')
      .notNull()
      .references(() => usageSources.key),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [index(USAGE_CONSTRAINTS.credentialSourceIndex).on(table.sourceKey)],
);

export const usagePricingVersions = pgTable('usage_pricing_versions', {
  number: integer('number').primaryKey(),
  rules: jsonb('rules').$type<RatingRule[]>().notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
});

export const usageSettings = pgTable(
  'usage_settings',
  {
    id: smallint('id').primaryKey().default(USAGE_SETTINGS_ROW_ID),
    unitName: text('unit_name').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      USAGE_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(USAGE_SETTINGS_ROW_ID))}`,
    ),
  ],
);

export const usageEvents = pgTable(
  'usage_events',
  {
    id: text('id').primaryKey(),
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
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(USAGE_CONSTRAINTS.uniqueEventSource).on(table.source, table.externalId),
    index(USAGE_CONSTRAINTS.eventOrganizationIndex).on(table.organizationId, table.occurredAt),
    tenantPolicy(USAGE_POLICIES.events, table.organizationId),
  ],
);

export const usageDailyAggregates = pgTable(
  'usage_daily_aggregates',
  {
    organizationId: text('organization_id').notNull(),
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
  ],
);

export const usageAccounts = pgTable(
  'usage_accounts',
  {
    organizationId: text('organization_id').primaryKey(),
    debtMicro: micro('debt_micro').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [tenantPolicy(USAGE_POLICIES.accounts, table.organizationId)],
);

export const creditGrants = pgTable(
  'credit_grants',
  {
    id: text('id').primaryKey(),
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
  ],
);

// Append-only.
export const creditLedger = pgTable(
  'credit_ledger',
  {
    id: text('id').primaryKey(),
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
  ],
);
