export const BILLING_CONSTRAINTS = {
  oneActiveConfiguration: 'billing_provider_configurations_one_active',
  uniqueConfigurationKey: 'billing_provider_configurations_key_unique',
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
  uniqueSubscriptionExternal: 'billing_subscriptions_external_unique',
  uniqueSubscriptionCatalog: 'billing_subscriptions_catalog_unique',
  uniqueActionKey: 'billing_scheduled_actions_key_unique',
  actionSubscriptionIndex: 'billing_scheduled_actions_subscription_idx',
} as const;

export const BILLING_POLICIES = {
  customers: 'billing_customers_tenant_isolation',
  checkouts: 'billing_checkouts_tenant_isolation',
  purchases: 'billing_purchases_tenant_isolation',
  subscriptions: 'billing_subscriptions_tenant_isolation',
  actions: 'billing_scheduled_actions_tenant_isolation',
} as const;

export const BILLING_SETTINGS_ROW_ID = 1;

// Same names as TENANT_SETTINGS of @pilo-platform/database (see the organizations domain).
export const TENANT_SETTING_NAMES = {
  organizationId: 'app.organization_id',
  crossTenant: 'app.cross_tenant',
} as const;
export const CROSS_TENANT_VALUE = 'on';
// Serializes one organization's sales (checkout, payment, purchase).
export const SALES_LOCK_NAMESPACE = 'billing:';

// Calls to a billing provider adapter (ADR-010): a slow or silent adapter is an unavailable one.
export const ADAPTER_TIMEOUT_MS = 15_000;
export const ADAPTER_DESCRIBE_TIMEOUT_MS = 3_000;
// The provider's error kind reported when Platform cannot use the adapter at all.
export const ADAPTER_UNAVAILABLE_TYPE = 'adapter_unavailable';

// This workload's TLS material, read once at startup when an adapter is in mtls mode (#99).
export const WORKLOAD_TLS_MATERIAL = Symbol('WORKLOAD_TLS_MATERIAL');
export const WORKLOAD_TLS_LOG_CONTEXT = 'WorkloadTls';
