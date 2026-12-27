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
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  BillingProviderName,
  CancellationTiming,
  RefundPolicy,
  WebhookEventKind,
  WebhookEventStatus,
  CheckoutStatus,
  RedemptionStatus,
  BillingSubscriptionStatus,
  CheckoutMode,
  ScheduledActionStatus,
  ScheduledActionType,
  SubscriptionEndReason,
  CancellationReason,
  RevenueEntryKind,
  DiscountDuration,
  PriceMappingOrigin,
  PriceTaxBehavior,
  ProviderPriceTaxBehavior,
  TaxHandling,
  InvoiceIssuer,
} from '../domain/billing.types.js';
import {
  BILLING_CONSTRAINTS,
  BILLING_POLICIES,
  BILLING_SETTINGS_ROW_ID,
  CROSS_TENANT_VALUE,
  TENANT_SETTING_NAMES,
} from './billing.constants.js';
import type { StoredPendingPlanChange } from './billing.types.js';

// Private to the billing domain. The provider configuration, settings, price mappings and the
// webhook inbox are instance data; billing customers are tenant-owned, with row level security
// forced in the migration.

const currentOrganization = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.organizationId}', true)`,
);
const crossTenant = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.crossTenant}', true) = '${CROSS_TENANT_VALUE}'`,
);

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

export const billingProviderConfigurations = pgTable(
  'billing_provider_configurations',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    key: text('key').notNull(),
    provider: text('provider').$type<BillingProviderName>().notNull(),
    externalAccountId: text('external_account_id').notNull(),
    accountName: text('account_name'),
    livemode: boolean('livemode').notNull(),
    // Ciphertexts, erased when the configuration is retired.
    apiSecret: text('api_secret'),
    webhookSecret: text('webhook_secret'),
    // The endpoint Pilo created at the provider; null when given by hand.
    webhookEndpointId: text('webhook_endpoint_id'),
    // Its full address as registered at the provider (#459); null when given by hand, and for
    // the configurations connected before it was kept.
    webhookUrl: text('webhook_url'),
    active: boolean('active').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    // How its new checkouts handle tax (#437); existing rows ask nothing of the provider.
    taxHandling: text('tax_handling').$type<TaxHandling>().notNull().default('none'),
    priceTaxBehavior: text('price_tax_behavior').$type<PriceTaxBehavior>(),
  },
  // One active configuration at most per application, whatever it does (#324).
  (table) => [
    unique(BILLING_CONSTRAINTS.uniqueConfigurationKey).on(table.applicationId, table.key),
    uniqueIndex(BILLING_CONSTRAINTS.oneActiveConfiguration)
      .on(table.applicationId, table.active)
      .where(sql`${table.active}`),
    // Secrets exist exactly until retirement, and only a disconnected configuration retires.
    check(
      BILLING_CONSTRAINTS.retiredConfigurationCheck,
      sql`(${table.retiredAt} is null and ${table.apiSecret} is not null and ${table.webhookSecret} is not null) or (${table.retiredAt} is not null and ${table.apiSecret} is null and ${table.webhookSecret} is null and not ${table.active})`,
    ),
    // Prices say whether tax is added or included exactly when tax is handled.
    check(
      BILLING_CONSTRAINTS.configurationTaxCheck,
      sql`(${table.taxHandling} = 'none') = (${table.priceTaxBehavior} is null)`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('billing_provider_configurations_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
    // The configurations a provider's webhook names by their key, whatever their application:
    // the call names no application, the signature then tells which one is meant (#464).
    // Read only.
    pgPolicy('billing_provider_configurations_presented', {
      for: 'select',
      using: sql`${table.key} = ${sql.raw(`current_setting('${TENANT_SETTING_NAMES.presentedConfigurationKey}', true)`)}`,
    }),
  ],
);

export const billingSettings = pgTable(
  'billing_settings',
  {
    id: smallint('id').notNull().default(BILLING_SETTINGS_ROW_ID),
    applicationId: applicationId(),
    successUrlTemplate: text('success_url_template'),
    cancelUrlTemplate: text('cancel_url_template'),
    portalReturnUrlTemplate: text('portal_return_url_template'),
    checkoutLinkUrlTemplate: text('checkout_link_url_template'),
    gracePeriodDays: integer('grace_period_days').notNull(),
    // Unused since D3 (a paid subscription simply ends after grace); kept for the instances
    // still running an older version during an upgrade, dropped later.
    onGraceExpired: text('on_grace_expired').notNull().default('DOWNGRADE_TO_DEFAULT'),
    refundPolicy: text('refund_policy').$type<RefundPolicy>().notNull(),
    cancellationTiming: text('cancellation_timing').$type<CancellationTiming>().notNull(),
    // Invoices of one-time purchases (#509): off until the seller's details are given.
    oneTimePurchaseInvoices: boolean('one_time_purchase_invoices').notNull().default(false),
    invoiceIssuer: jsonb('invoice_issuer').$type<InvoiceIssuer>(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One row per application (#324).
    primaryKey({ name: 'billing_settings_pk', columns: [table.applicationId, table.id] }),
    check(
      BILLING_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(BILLING_SETTINGS_ROW_ID))}`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('billing_settings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Catalog prices are referenced by id, without a foreign key across domains.
export const billingPriceMappings = pgTable(
  'billing_price_mappings',
  {
    catalogPriceId: text('catalog_price_id').notNull(),
    applicationId: applicationId(),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalPriceId: text('external_price_id').notNull(),
    // Existing rows were linked by hand (#437).
    origin: text('origin').$type<PriceMappingOrigin>().notNull().default('MANUAL'),
    // What the provider's price says about tax; null until Pilo read it.
    taxBehavior: text('tax_behavior').$type<ProviderPriceTaxBehavior>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: BILLING_CONSTRAINTS.mappingPrimaryKey,
      columns: [table.catalogPriceId, table.providerConfigurationId],
    }),
    // The rows of the current application only (#324).
    pgPolicy('billing_price_mappings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The provider prices a catalog price was mapped to before its mapping was replaced (#437):
// subscriptions still billed with one keep resolving to their catalog price.
export const billingRetiredPriceMappings = pgTable(
  'billing_retired_price_mappings',
  {
    applicationId: applicationId(),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalPriceId: text('external_price_id').notNull(),
    catalogPriceId: text('catalog_price_id').notNull(),
    origin: text('origin').$type<PriceMappingOrigin>().notNull(),
    retiredAt: timestamp('retired_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: BILLING_CONSTRAINTS.retiredMappingPrimaryKey,
      columns: [table.providerConfigurationId, table.externalPriceId, table.catalogPriceId],
    }),
    pgPolicy('billing_retired_price_mappings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The provider products Pilo created for catalog products (#437), per configuration. Catalog
// products are referenced by id, without a foreign key across domains.
export const billingProviderProducts = pgTable(
  'billing_provider_products',
  {
    catalogProductId: text('catalog_product_id').notNull(),
    applicationId: applicationId(),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalProductId: text('external_product_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: BILLING_CONSTRAINTS.providerProductPrimaryKey,
      columns: [table.catalogProductId, table.providerConfigurationId],
    }),
    pgPolicy('billing_provider_products_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The catalog products that provider products were imported into (#437), per configuration:
// a later import of the same provider product adds its prices to the same catalog product. The
// provider's product stays the admin's, so it is never a row of billing_provider_products.
export const billingImportedProducts = pgTable(
  'billing_imported_products',
  {
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalProductId: text('external_product_id').notNull(),
    applicationId: applicationId(),
    catalogProductId: text('catalog_product_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: BILLING_CONSTRAINTS.importedProductPrimaryKey,
      columns: [table.providerConfigurationId, table.externalProductId],
    }),
    pgPolicy('billing_imported_products_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// How a provider classifies the application's products for tax (#437): the default of a
// provider (no product), and a product's own. The catalog never learns about providers.
export const billingProductTaxCodes = pgTable(
  'billing_product_tax_codes',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    provider: text('provider').$type<BillingProviderName>().notNull(),
    catalogProductId: text('catalog_product_id'),
    taxCode: text('tax_code').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex(BILLING_CONSTRAINTS.uniqueDefaultTaxCode)
      .on(table.applicationId, table.provider)
      .where(sql`${table.catalogProductId} is null`),
    uniqueIndex(BILLING_CONSTRAINTS.uniqueProductTaxCode)
      .on(table.applicationId, table.provider, table.catalogProductId)
      .where(sql`${table.catalogProductId} is not null`),
    pgPolicy('billing_product_tax_codes_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Discounts and promotion codes (ADR-017): instance data, like price mappings, without tenant.
export const billingDiscounts = pgTable(
  'billing_discounts',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    name: text('name').notNull(),
    percentOff: smallint('percent_off'),
    amountOff: integer('amount_off'),
    currency: text('currency'),
    duration: text('duration').$type<DiscountDuration>().notNull(),
    durationMonths: smallint('duration_months'),
    productIds: jsonb('product_ids').$type<string[]>().notNull(),
    maxRedemptions: integer('max_redemptions'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // A percentage, or an amount with its currency.
    check(
      BILLING_CONSTRAINTS.discountValueCheck,
      sql`(${table.percentOff} is not null and ${table.amountOff} is null and ${table.currency} is null) or (${table.percentOff} is null and ${table.amountOff} is not null and ${table.currency} is not null)`,
    ),
    check(
      BILLING_CONSTRAINTS.discountDurationCheck,
      sql`(${table.duration} = 'REPEATING' and ${table.durationMonths} is not null) or (${table.duration} in ('ONCE', 'FOREVER') and ${table.durationMonths} is null)`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('billing_discounts_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const billingPromotionCodes = pgTable(
  'billing_promotion_codes',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    discountId: text('discount_id')
      .notNull()
      .references(() => billingDiscounts.id),
    code: text('code').notNull(),
    // The code in upper case: codes are unique without case.
    codeKey: text('code_key').notNull(),
    maxRedemptions: integer('max_redemptions'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(BILLING_CONSTRAINTS.uniquePromotionCode).on(table.applicationId, table.codeKey),
    index(BILLING_CONSTRAINTS.promotionCodeDiscountIndex).on(table.discountId),
    // The rows of the current application only (#324).
    pgPolicy('billing_promotion_codes_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Links an admin shares to buy one catalog price (ADR-017 § 4). The price is the catalog's: no
// foreign key across domains.
export const billingCheckoutLinks = pgTable(
  'billing_checkout_links',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    token: text('token').notNull(),
    name: text('name').notNull(),
    catalogPriceId: text('catalog_price_id').notNull(),
    quantity: integer('quantity').notNull(),
    promotionCodeId: text('promotion_code_id').references(() => billingPromotionCodes.id),
    successUrlTemplate: text('success_url_template'),
    cancelUrlTemplate: text('cancel_url_template'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(BILLING_CONSTRAINTS.uniqueCheckoutLinkToken).on(table.token),
    // The rows of the current application only (#324).
    pgPolicy('billing_checkout_links_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The provider's coupon of a discount, per configuration (ADR-017 § 2): created by the adapter at
// the discount's first checkout, then reused.
export const billingCouponMappings = pgTable(
  'billing_coupon_mappings',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    discountId: text('discount_id')
      .notNull()
      .references(() => billingDiscounts.id),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalCouponId: text('external_coupon_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(BILLING_CONSTRAINTS.uniqueCouponMapping).on(
      table.discountId,
      table.providerConfigurationId,
    ),
    // The rows of the current application only (#324).
    pgPolicy('billing_coupon_mappings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const billingCustomers = pgTable(
  'billing_customers',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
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
    // Narrows the policies above to the current application (#324).
    pgPolicy('billing_customers_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Received before the organization is known: instance data.
export const billingWebhookEvents = pgTable(
  'billing_webhook_events',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalEventId: text('external_event_id').notNull(),
    type: text('type').notNull(),
    kind: text('kind').$type<WebhookEventKind>(),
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
    // The rows of the current application only (#324).
    pgPolicy('billing_webhook_events_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Tenant-owned; the worker finds an organization from the provider's session with an explicit
// cross-tenant read (docs/SECURITY.md → Cross-tenant operations).
export const billingCheckouts = pgTable(
  'billing_checkouts',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    accountId: text('account_id').notNull(),
    // Existing rows are one-time payments (D2).
    mode: text('mode').$type<CheckoutMode>().notNull().default('payment'),
    // The sale's snapshot.
    catalogPriceId: text('catalog_price_id').notNull(),
    productRevisionId: text('product_revision_id').notNull(),
    productName: text('product_name').notNull(),
    externalPriceId: text('external_price_id').notNull(),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    quantity: integer('quantity').notNull(),
    // A subscription's billing interval (#217); null for a one-time payment.
    interval: text('interval').$type<'month' | 'year'>(),
    intervalCount: integer('interval_count'),
    status: text('status').$type<CheckoutStatus>().notNull(),
    externalSessionId: text('external_session_id'),
    url: text('url'),
    externalPaymentId: text('external_payment_id'),
    // The discount a promotion code applied, frozen with the sale (ADR-017 § 1).
    discountId: text('discount_id').references(() => billingDiscounts.id),
    promotionCodeId: text('promotion_code_id').references(() => billingPromotionCodes.id),
    promotionCode: text('promotion_code'),
    discountAmount: integer('discount_amount').notNull().default(0),
    // Days of free trial the subscription starts with (#240); the amount is then 0.
    trialDays: integer('trial_days'),
    // The configuration's tax handling when the checkout was created, and the tax the provider
    // computed, known once paid (#437). Existing rows asked nothing of the provider.
    taxHandling: text('tax_handling').$type<TaxHandling>().notNull().default('none'),
    priceTaxBehavior: text('price_tax_behavior').$type<PriceTaxBehavior>(),
    taxAmount: integer('tax_amount').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      BILLING_CONSTRAINTS.checkoutDiscountCheck,
      sql`(${table.discountId} is null and ${table.promotionCodeId} is null and ${table.promotionCode} is null and ${table.discountAmount} = 0) or (${table.discountId} is not null and ${table.promotionCodeId} is not null and ${table.promotionCode} is not null and ${table.discountAmount} >= 0)`,
    ),
    unique(BILLING_CONSTRAINTS.uniqueCheckoutSession).on(
      table.providerConfigurationId,
      table.externalSessionId,
    ),
    index(BILLING_CONSTRAINTS.checkoutOrganizationIndex).on(table.organizationId),
    pgPolicy(BILLING_POLICIES.checkouts, {
      for: 'all',
      using: sql`${sql.identifier('organization_id')} = ${currentOrganization} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('billing_checkouts_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// A place a checkout holds on a discount and its code (ADR-017 § 1): reserved while the checkout
// is pending, kept once it is paid, removed once it failed or expired. Instance data counted
// across organizations, like the discounts.
export const billingRedemptions = pgTable(
  'billing_redemptions',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    discountId: text('discount_id')
      .notNull()
      .references(() => billingDiscounts.id),
    promotionCodeId: text('promotion_code_id')
      .notNull()
      .references(() => billingPromotionCodes.id),
    checkoutId: text('checkout_id')
      .notNull()
      .references(() => billingCheckouts.id),
    organizationId: text('organization_id').notNull(),
    status: text('status').$type<RedemptionStatus>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(BILLING_CONSTRAINTS.uniqueRedemptionCheckout).on(table.checkoutId),
    index(BILLING_CONSTRAINTS.redemptionDiscountIndex).on(table.discountId),
    index(BILLING_CONSTRAINTS.redemptionPromotionCodeIndex).on(table.promotionCodeId),
    // The rows of the current application only (#324).
    pgPolicy('billing_redemptions_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// One per checkout, per provider payment and per catalog purchase, whatever the events.
export const billingPurchases = pgTable(
  'billing_purchases',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    checkoutId: text('checkout_id')
      .notNull()
      .references(() => billingCheckouts.id),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalPaymentId: text('external_payment_id').notNull(),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    catalogPurchaseId: text('catalog_purchase_id'),
    paidAt: timestamp('paid_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(BILLING_CONSTRAINTS.uniquePurchaseCheckout).on(table.checkoutId),
    unique(BILLING_CONSTRAINTS.uniquePurchasePayment).on(
      table.providerConfigurationId,
      table.externalPaymentId,
    ),
    unique(BILLING_CONSTRAINTS.uniquePurchaseCatalog).on(table.catalogPurchaseId),
    pgPolicy(BILLING_POLICIES.purchases, {
      for: 'all',
      using: sql`${sql.identifier('organization_id')} = ${currentOrganization}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('billing_purchases_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The financial relation of a paid subscription: billing is its clock (docs/BILLING.md § 5.2).
export const billingSubscriptions = pgTable(
  'billing_subscriptions',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    checkoutId: text('checkout_id')
      .notNull()
      .references(() => billingCheckouts.id),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    externalSubscriptionId: text('external_subscription_id').notNull(),
    catalogSubscriptionId: text('catalog_subscription_id'),
    // The plan the catalog applies (D4); nullable for rows written before, backfilled from the
    // checkout by the migration.
    catalogPriceId: text('catalog_price_id'),
    quantity: integer('quantity'),
    // A change asked to the provider, until it applies it (dates as ISO strings).
    pendingChange: jsonb('pending_change').$type<StoredPendingPlanChange>(),
    status: text('status').$type<BillingSubscriptionStatus>().notNull(),
    currentPeriodStart: timestamp('current_period_start', { withTimezone: true }).notNull(),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }).notNull(),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull(),
    // Why it is canceled, when said (#533).
    cancellationReason: text('cancellation_reason').$type<CancellationReason>(),
    cancellationComment: text('cancellation_comment'),
    endRequestedFor: text('end_requested_for').$type<SubscriptionEndReason>(),
    endReason: text('end_reason').$type<SubscriptionEndReason>(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    // The discount it started with (ADR-017 § 3): its value, and when it stops applying (null:
    // FOREVER).
    discountId: text('discount_id').references(() => billingDiscounts.id),
    discountPercentOff: smallint('discount_percent_off'),
    discountAmountOff: integer('discount_amount_off'),
    discountCurrency: text('discount_currency'),
    discountEndsAt: timestamp('discount_ends_at', { withTimezone: true }),
    // The end of the free trial it started with (#240).
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      BILLING_CONSTRAINTS.subscriptionDiscountCheck,
      sql`(${table.discountId} is null and ${table.discountPercentOff} is null and ${table.discountAmountOff} is null and ${table.discountCurrency} is null and ${table.discountEndsAt} is null) or (${table.discountId} is not null and ((${table.discountPercentOff} is not null and ${table.discountAmountOff} is null and ${table.discountCurrency} is null) or (${table.discountPercentOff} is null and ${table.discountAmountOff} is not null and ${table.discountCurrency} is not null)))`,
    ),
    unique(BILLING_CONSTRAINTS.uniqueSubscriptionCheckout).on(table.checkoutId),
    // The paid subscriptions of an organization, oldest first, read page by page (#415): the
    // table had no index by organization.
    index(BILLING_CONSTRAINTS.subscriptionPageIndex).on(
      table.organizationId,
      table.createdAt,
      table.id,
    ),
    unique(BILLING_CONSTRAINTS.uniqueSubscriptionExternal).on(
      table.providerConfigurationId,
      table.externalSubscriptionId,
    ),
    unique(BILLING_CONSTRAINTS.uniqueSubscriptionCatalog).on(table.catalogSubscriptionId),
    pgPolicy(BILLING_POLICIES.subscriptions, {
      for: 'all',
      using: sql`${sql.identifier('organization_id')} = ${currentOrganization} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('billing_subscriptions_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The business truth of planned actions; pg-boss only wakes them up.
export const billingScheduledActions = pgTable(
  'billing_scheduled_actions',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    billingSubscriptionId: text('billing_subscription_id')
      .notNull()
      .references(() => billingSubscriptions.id),
    type: text('type').$type<ScheduledActionType>().notNull(),
    executeAt: timestamp('execute_at', { withTimezone: true }).notNull(),
    status: text('status').$type<ScheduledActionStatus>().notNull(),
    deduplicationKey: text('deduplication_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    doneAt: timestamp('done_at', { withTimezone: true }),
  },
  (table) => [
    unique(BILLING_CONSTRAINTS.uniqueActionKey).on(table.deduplicationKey),
    index(BILLING_CONSTRAINTS.actionSubscriptionIndex).on(table.billingSubscriptionId),
    pgPolicy(BILLING_POLICIES.actions, {
      for: 'all',
      using: sql`${sql.identifier('organization_id')} = ${currentOrganization} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('billing_scheduled_actions_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The revenue journal (#181): append-only, one row per deduplication key, written with the
// transition it records. The admin analytics read it across organizations.
export const billingRevenueEntries = pgTable(
  'billing_revenue_entries',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    providerConfigurationId: text('provider_configuration_id')
      .notNull()
      .references(() => billingProviderConfigurations.id),
    kind: text('kind').$type<RevenueEntryKind>().notNull(),
    billingSubscriptionId: text('billing_subscription_id').references(
      () => billingSubscriptions.id,
    ),
    billingPurchaseId: text('billing_purchase_id').references(() => billingPurchases.id),
    currency: text('currency').notNull(),
    // Net of tax; the tax collected with it is kept apart (#437).
    collected: integer('collected').notNull(),
    tax: integer('tax').notNull().default(0),
    mrrChange: integer('mrr_change').notNull(),
    externalInvoiceId: text('external_invoice_id'),
    deduplicationKey: text('deduplication_key').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(BILLING_CONSTRAINTS.uniqueRevenueKey).on(table.deduplicationKey),
    index(BILLING_CONSTRAINTS.revenueOccurredIndex).on(table.occurredAt),
    pgPolicy(BILLING_POLICIES.revenue, {
      for: 'all',
      using: sql`${sql.identifier('organization_id')} = ${currentOrganization} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('billing_revenue_entries_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);
