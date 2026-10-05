import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  BillingProviderName,
  CancellationTiming,
  GraceExpiredOutcome,
  RefundPolicy,
  WebhookEventStatus,
} from '../domain/billing.types.js';
import {
  BILLING_CONSTRAINTS,
  BILLING_POLICIES,
  BILLING_SETTINGS_ROW_ID,
  TENANT_SETTING_NAMES,
} from './billing.constants.js';

// Private to the billing domain. The provider configuration, settings, price mappings and the
// webhook inbox are instance data; billing customers are tenant-owned, with row level security
// forced in the migration.

const currentOrganization = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.organizationId}', true)`,
);

export const billingProviderConfigurations = pgTable(
  'billing_provider_configurations',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    provider: text('provider').$type<BillingProviderName>().notNull(),
    externalAccountId: text('external_account_id').notNull(),
    // Ciphertexts.
    apiSecret: text('api_secret').notNull(),
    webhookSecret: text('webhook_secret').notNull(),
    active: boolean('active').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
  },
  // One active configuration at most, whatever the application does.
  (table) => [
    unique(BILLING_CONSTRAINTS.uniqueConfigurationKey).on(table.key),
    uniqueIndex(BILLING_CONSTRAINTS.oneActiveConfiguration)
      .on(table.active)
      .where(sql`${table.active}`),
  ],
);

export const billingSettings = pgTable(
  'billing_settings',
  {
    id: smallint('id').primaryKey().default(BILLING_SETTINGS_ROW_ID),
    successUrlTemplate: text('success_url_template'),
    cancelUrlTemplate: text('cancel_url_template'),
    portalReturnUrlTemplate: text('portal_return_url_template'),
    gracePeriodDays: integer('grace_period_days').notNull(),
    onGraceExpired: text('on_grace_expired').$type<GraceExpiredOutcome>().notNull(),
    refundPolicy: text('refund_policy').$type<RefundPolicy>().notNull(),
    cancellationTiming: text('cancellation_timing').$type<CancellationTiming>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      BILLING_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(BILLING_SETTINGS_ROW_ID))}`,
    ),
  ],
);

// Catalog prices are referenced by id, without a foreign key across domains.
export const billingPriceMappings = pgTable(
  'billing_price_mappings',
  {
    catalogPriceId: text('catalog_price_id').notNull(),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalPriceId: text('external_price_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: BILLING_CONSTRAINTS.mappingPrimaryKey,
      columns: [table.catalogPriceId, table.providerConfigurationId],
    }),
  ],
);

export const billingCustomers = pgTable(
  'billing_customers',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalCustomerId: text('external_customer_id').notNull(),
    email: text('email'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(BILLING_CONSTRAINTS.uniqueCustomerPerConfiguration).on(
      table.organizationId,
      table.providerConfigurationId,
    ),
    unique(BILLING_CONSTRAINTS.uniqueExternalCustomer).on(
      table.providerConfigurationId,
      table.externalCustomerId,
    ),
    pgPolicy(BILLING_POLICIES.customers, {
      for: 'all',
      using: sql`${sql.identifier('organization_id')} = ${currentOrganization}`,
    }),
  ],
);

// Received before the organization is known: instance data.
export const billingWebhookEvents = pgTable(
  'billing_webhook_events',
  {
    id: text('id').primaryKey(),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalEventId: text('external_event_id').notNull(),
    type: text('type').notNull(),
    externalObjectId: text('external_object_id'),
    status: text('status').$type<WebhookEventStatus>().notNull(),
    attempts: integer('attempts').notNull(),
    lastError: text('last_error'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (table) => [
    unique(BILLING_CONSTRAINTS.uniqueWebhookEvent).on(
      table.providerConfigurationId,
      table.externalEventId,
    ),
    index(BILLING_CONSTRAINTS.webhookStatusIndex).on(table.status, table.receivedAt),
  ],
);
