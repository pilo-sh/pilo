export const BILLING_CONSTRAINTS = {
  oneActiveConfiguration: 'billing_provider_configurations_one_active',
  uniqueConfigurationKey: 'billing_provider_configurations_key_unique',
  retiredConfigurationCheck: 'billing_provider_configurations_retired_check',
  singleSettingsRowCheck: 'billing_settings_single_row_check',
  mappingPrimaryKey: 'billing_price_mappings_pk',
  uniqueCustomerPerConfiguration: 'billing_customers_organization_configuration_unique',
  uniqueExternalCustomer: 'billing_customers_external_unique',
  uniqueWebhookEvent: 'billing_webhook_events_external_unique',
  webhookStatusIndex: 'billing_webhook_events_status_received_idx',
  uniqueCheckoutSession: 'billing_checkouts_session_unique',
  checkoutOrganizationIndex: 'billing_checkouts_organization_idx',
  uniquePurchaseCheckout: 'billing_purchases_checkout_unique',
  uniquePurchasePayment: 'billing_purchases_payment_unique',
  uniquePurchaseCatalog: 'billing_purchases_catalog_unique',
  uniqueSubscriptionCheckout: 'billing_subscriptions_checkout_unique',
  subscriptionPageIndex: 'billing_subscriptions_organization_created_idx',
  uniqueSubscriptionExternal: 'billing_subscriptions_external_unique',
  uniqueSubscriptionCatalog: 'billing_subscriptions_catalog_unique',
  uniqueActionKey: 'billing_scheduled_actions_key_unique',
  actionSubscriptionIndex: 'billing_scheduled_actions_subscription_idx',
  uniqueRevenueKey: 'billing_revenue_entries_key_unique',
  revenueOccurredIndex: 'billing_revenue_entries_occurred_idx',
  discountValueCheck: 'billing_discounts_value_check',
  discountDurationCheck: 'billing_discounts_duration_check',
  uniquePromotionCode: 'billing_promotion_codes_code_key_unique',
  promotionCodeDiscountIndex: 'billing_promotion_codes_discount_idx',
  uniqueCouponMapping: 'billing_coupon_mappings_discount_configuration_unique',
  uniqueRedemptionCheckout: 'billing_redemptions_checkout_unique',
  redemptionDiscountIndex: 'billing_redemptions_discount_idx',
  redemptionPromotionCodeIndex: 'billing_redemptions_promotion_code_idx',
  checkoutDiscountCheck: 'billing_checkouts_discount_check',
  subscriptionDiscountCheck: 'billing_subscriptions_discount_check',
  uniqueCheckoutLinkToken: 'billing_checkout_links_token_unique',
  configurationTaxCheck: 'billing_provider_configurations_tax_check',
  retiredMappingPrimaryKey: 'billing_retired_price_mappings_pk',
  providerProductPrimaryKey: 'billing_provider_products_pk',
  importedProductPrimaryKey: 'billing_imported_products_pk',
  uniqueDefaultTaxCode: 'billing_product_tax_codes_default_unique',
  uniqueProductTaxCode: 'billing_product_tax_codes_product_unique',
} as const;

export const BILLING_POLICIES = {
  customers: 'billing_customers_tenant_isolation',
  checkouts: 'billing_checkouts_tenant_isolation',
  purchases: 'billing_purchases_tenant_isolation',
  subscriptions: 'billing_subscriptions_tenant_isolation',
  actions: 'billing_scheduled_actions_tenant_isolation',
  revenue: 'billing_revenue_entries_tenant_isolation',
} as const;

export const BILLING_SETTINGS_ROW_ID = 1;

// Same names as TENANT_SETTINGS of @pilo/database (see the organizations domain).
export const TENANT_SETTING_NAMES = {
  organizationId: 'app.organization_id',
  crossTenant: 'app.cross_tenant',
  // The configuration key a provider's call presents in its address (#464): set for that lookup
  // alone, it shows the configurations of that key whatever their application. Read only.
  presentedConfigurationKey: 'app.billing_configuration_key',
} as const;
export const CROSS_TENANT_VALUE = 'on';
// Serializes one organization's sales (checkout, payment, purchase).
export const SALES_LOCK_NAMESPACE = 'billing:';

export const BILLING_EVENT_WRITER = Symbol('BILLING_EVENT_WRITER');
