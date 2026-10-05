export const BILLING_CONSTRAINTS = {
  oneActiveConfiguration: 'billing_provider_configurations_one_active',
  uniqueConfigurationKey: 'billing_provider_configurations_key_unique',
  singleSettingsRowCheck: 'billing_settings_single_row_check',
  mappingPrimaryKey: 'billing_price_mappings_pk',
  uniqueCustomerPerConfiguration: 'billing_customers_organization_configuration_unique',
  uniqueExternalCustomer: 'billing_customers_external_unique',
  uniqueWebhookEvent: 'billing_webhook_events_external_unique',
  webhookStatusIndex: 'billing_webhook_events_status_received_idx',
} as const;

export const BILLING_POLICIES = {
  customers: 'billing_customers_tenant_isolation',
} as const;

export const BILLING_SETTINGS_ROW_ID = 1;

// Same names as TENANT_SETTINGS of @pilo-platform/database (see the organizations domain).
export const TENANT_SETTING_NAMES = { organizationId: 'app.organization_id' } as const;

// Stripe: the API version the adapter was written against, pinned so that an account upgrade
// never changes what the adapter reads.
export const STRIPE_API_VERSION = '2026-09-30.endive';
export const STRIPE_SIGNATURE_HEADER = 'stripe-signature';
