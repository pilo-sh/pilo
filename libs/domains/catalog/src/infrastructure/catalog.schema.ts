import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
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
  GROUP_SELECTIONS,
  PRODUCT_KINDS,
  PRODUCT_VISIBILITIES,
  PRICE_TYPES,
  PURCHASE_STATUSES,
  SUBSCRIPTION_STATUSES,
} from '../domain/catalog.constants.js';
import type {
  AllocationDefinition,
  EntitlementGrant,
  ProductVisibility,
  SubscriptionManagement,
  CancellationReason,
  Metadata,
} from '../domain/catalog.types.js';
import {
  CATALOG_CONSTRAINTS,
  CATALOG_POLICIES,
  CATALOG_SETTINGS_ROW_ID,
  CROSS_TENANT_VALUE,
  TENANT_SETTING_NAMES,
} from './catalog.constants.js';
import type { StoredPendingChange } from './catalog.types.js';

// Private to the catalog domain. The catalog itself is instance data (no row level
// security); what organizations own is tenant-owned, with row level security forced in the
// migration.

const currentOrganization = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.organizationId}', true)`,
);
const crossTenant = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.crossTenant}', true) = '${CROSS_TENANT_VALUE}'`,
);

function inList(values: readonly string[]) {
  return sql.raw(values.map((value) => `'${value}'`).join(', '));
}

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
};

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

export const catalogProductGroups = pgTable(
  'catalog_product_groups',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    selection: text('selection').notNull(),
    defaultProductId: text('default_product_id'),
    defaultPriceId: text('default_price_id'),
    ...timestamps,
  },
  (table) => [
    unique(CATALOG_CONSTRAINTS.uniqueGroupKey).on(table.applicationId, table.key),
    check(
      CATALOG_CONSTRAINTS.groupSelectionCheck,
      sql`${table.selection} in (${inList(GROUP_SELECTIONS)})`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('catalog_product_groups_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const catalogMarkets = pgTable(
  'catalog_markets',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    countries: text('countries').array().notNull(),
    currency: text('currency').notNull(),
    active: boolean('active').notNull(),
    ...timestamps,
  },
  (table) => [
    unique(CATALOG_CONSTRAINTS.uniqueMarketKey).on(table.applicationId, table.key),
    // The rows of the current application only (#324).
    pgPolicy('catalog_markets_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const catalogProducts = pgTable(
  'catalog_products',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    groupId: text('group_id'),
    currentRevision: integer('current_revision').notNull(),
    active: boolean('active').notNull(),
    metadata: jsonb('metadata').$type<Metadata>().notNull().default({}),
    visibility: text('visibility').$type<ProductVisibility>().notNull().default('PUBLIC'),
    ...timestamps,
  },
  (table) => [
    unique(CATALOG_CONSTRAINTS.uniqueProductKey).on(table.applicationId, table.key),
    check(CATALOG_CONSTRAINTS.productKindCheck, sql`${table.kind} in (${inList(PRODUCT_KINDS)})`),
    check(
      CATALOG_CONSTRAINTS.productVisibilityCheck,
      sql`${table.visibility} in (${inList(PRODUCT_VISIBILITIES)})`,
    ),
    foreignKey({
      name: CATALOG_CONSTRAINTS.productGroupForeignKey,
      columns: [table.groupId],
      foreignColumns: [catalogProductGroups.id],
    }),
    // The rows of the current application only (#324).
    pgPolicy('catalog_products_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const catalogProductRevisions = pgTable(
  'catalog_product_revisions',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    productId: text('product_id').notNull(),
    number: integer('number').notNull(),
    entitlements: jsonb('entitlements').$type<EntitlementGrant[]>().notNull(),
    allocations: jsonb('allocations').$type<AllocationDefinition[]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(CATALOG_CONSTRAINTS.uniqueRevisionNumber).on(table.productId, table.number),
    foreignKey({
      name: CATALOG_CONSTRAINTS.revisionProductForeignKey,
      columns: [table.productId],
      foreignColumns: [catalogProducts.id],
    }).onDelete('cascade'),
    // The rows of the current application only (#324).
    pgPolicy('catalog_product_revisions_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const catalogPrices = pgTable(
  'catalog_prices',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    productId: text('product_id').notNull(),
    marketId: text('market_id'),
    type: text('type').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    interval: text('interval'),
    intervalCount: integer('interval_count').notNull(),
    trialDays: integer('trial_days'),
    active: boolean('active').notNull(),
    metadata: jsonb('metadata').$type<Metadata>().notNull().default({}),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: CATALOG_CONSTRAINTS.priceProductForeignKey,
      columns: [table.productId],
      foreignColumns: [catalogProducts.id],
    }).onDelete('cascade'),
    check(CATALOG_CONSTRAINTS.priceTypeCheck, sql`${table.type} in (${inList(PRICE_TYPES)})`),
    foreignKey({
      name: CATALOG_CONSTRAINTS.priceMarketForeignKey,
      columns: [table.marketId],
      foreignColumns: [catalogMarkets.id],
    }),
    // The rows of the current application only (#324).
    pgPolicy('catalog_prices_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Editorial descriptions of revisions, editable (docs/CATALOG.md → Traductions).
export const catalogProductTranslations = pgTable(
  'catalog_product_translations',
  {
    revisionId: text('revision_id').notNull(),
    applicationId: applicationId(),
    locale: text('locale').notNull(),
    name: text('name').notNull(),
    shortDescription: text('short_description'),
    description: text('description'),
    highlights: text('highlights').array().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: CATALOG_CONSTRAINTS.translationPrimaryKey,
      columns: [table.revisionId, table.locale],
    }),
    foreignKey({
      name: CATALOG_CONSTRAINTS.translationRevisionForeignKey,
      columns: [table.revisionId],
      foreignColumns: [catalogProductRevisions.id],
    }).onDelete('cascade'),
    // The rows of the current application only (#324).
    pgPolicy('catalog_product_translations_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const catalogSettings = pgTable(
  'catalog_settings',
  {
    id: smallint('id').notNull().default(CATALOG_SETTINGS_ROW_ID),
    applicationId: applicationId(),
    primaryGroupId: text('primary_group_id'),
    defaultLocale: text('default_locale').notNull(),
    supportedLocales: text('supported_locales').array().notNull(),
    upgradeTiming: text('upgrade_timing').notNull(),
    downgradeTiming: text('downgrade_timing').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One row per application (#324).
    primaryKey({ name: 'catalog_settings_pk', columns: [table.applicationId, table.id] }),
    check(
      CATALOG_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(CATALOG_SETTINGS_ROW_ID))}`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('catalog_settings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Tenant-owned; reached across organizations only by explicit admin operations.
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    // Organization id; no foreign key across domains.
    organizationId: text('organization_id').notNull(),
    productId: text('product_id').notNull(),
    revisionId: text('revision_id').notNull(),
    priceId: text('price_id').notNull(),
    quantity: integer('quantity').notNull(),
    status: text('status').notNull(),
    // Existing rows are catalog-renewed subscriptions.
    management: text('management').$type<SubscriptionManagement>().notNull().default('AUTONOMOUS'),
    reference: text('reference'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    billingAnchor: timestamp('billing_anchor', { withTimezone: true }).notNull(),
    currentPeriodStart: timestamp('current_period_start', { withTimezone: true }).notNull(),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }).notNull(),
    allocatedUntil: timestamp('allocated_until', { withTimezone: true }).notNull(),
    pendingChange: jsonb('pending_change').$type<StoredPendingChange>(),
    canceledAt: timestamp('canceled_at', { withTimezone: true }),
    // Why it was canceled, when said (#533).
    cancellationReason: text('cancellation_reason').$type<CancellationReason>(),
    cancellationComment: text('cancellation_comment'),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    // The end of the free trial it started with (#240).
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    unique(CATALOG_CONSTRAINTS.uniqueSubscriptionReference).on(
      table.applicationId,
      table.reference,
    ),
    foreignKey({
      name: CATALOG_CONSTRAINTS.subscriptionProductForeignKey,
      columns: [table.productId],
      foreignColumns: [catalogProducts.id],
    }),
    foreignKey({
      name: CATALOG_CONSTRAINTS.subscriptionRevisionForeignKey,
      columns: [table.revisionId],
      foreignColumns: [catalogProductRevisions.id],
    }),
    foreignKey({
      name: CATALOG_CONSTRAINTS.subscriptionPriceForeignKey,
      columns: [table.priceId],
      foreignColumns: [catalogPrices.id],
    }),
    check(
      CATALOG_CONSTRAINTS.subscriptionStatusCheck,
      sql`${table.status} in (${inList(SUBSCRIPTION_STATUSES)})`,
    ),
    index(CATALOG_CONSTRAINTS.subscriptionOrganizationIndex).on(table.organizationId),
    index(CATALOG_CONSTRAINTS.subscriptionRevisionIndex).on(table.revisionId),
    // The worker's sweep of autonomous subscriptions whose period is over.
    index(CATALOG_CONSTRAINTS.subscriptionPeriodEndIndex).on(table.currentPeriodEnd),
    pgPolicy(CATALOG_POLICIES.subscriptions, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('subscriptions_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const purchases = pgTable(
  'purchases',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    productId: text('product_id').notNull(),
    revisionId: text('revision_id').notNull(),
    priceId: text('price_id').notNull(),
    quantity: integer('quantity').notNull(),
    status: text('status').notNull(),
    purchasedAt: timestamp('purchased_at', { withTimezone: true }).notNull(),
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
    reference: text('reference'),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: CATALOG_CONSTRAINTS.purchaseProductForeignKey,
      columns: [table.productId],
      foreignColumns: [catalogProducts.id],
    }),
    foreignKey({
      name: CATALOG_CONSTRAINTS.purchaseRevisionForeignKey,
      columns: [table.revisionId],
      foreignColumns: [catalogProductRevisions.id],
    }),
    foreignKey({
      name: CATALOG_CONSTRAINTS.purchasePriceForeignKey,
      columns: [table.priceId],
      foreignColumns: [catalogPrices.id],
    }),
    check(
      CATALOG_CONSTRAINTS.purchaseStatusCheck,
      sql`${table.status} in (${inList(PURCHASE_STATUSES)})`,
    ),
    index(CATALOG_CONSTRAINTS.purchaseOrganizationIndex).on(table.organizationId),
    // The purchases of an organization, oldest first, read page by page (#415).
    index(CATALOG_CONSTRAINTS.purchasePageIndex).on(
      table.organizationId,
      table.createdAt,
      table.id,
    ),
    index(CATALOG_CONSTRAINTS.purchaseRevisionIndex).on(table.revisionId),
    unique(CATALOG_CONSTRAINTS.uniquePurchaseReference).on(table.applicationId, table.reference),
    pgPolicy(CATALOG_POLICIES.purchases, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('purchases_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Allocations granted per period by subscriptions and purchases; they become credit
// balances in the usage domain (docs/USAGE.md).
export const catalogAllocations = pgTable(
  'catalog_allocations',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    subscriptionId: text('subscription_id'),
    purchaseId: text('purchase_id'),
    unit: text('unit').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    reason: text('reason').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(CATALOG_CONSTRAINTS.uniqueAllocationKey).on(table.applicationId, table.idempotencyKey),
    index(CATALOG_CONSTRAINTS.allocationOrganizationIndex).on(table.organizationId),
    pgPolicy(CATALOG_POLICIES.allocations, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('catalog_allocations_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);
