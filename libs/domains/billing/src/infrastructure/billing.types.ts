import type {
  billingCheckouts,
  billingCustomers,
  billingPurchases,
  billingPriceMappings,
  billingProviderConfigurations,
  billingWebhookEvents,
} from './billing.schema.js';

export type ProviderConfigurationRow = typeof billingProviderConfigurations.$inferSelect;
export type PriceMappingRow = typeof billingPriceMappings.$inferSelect;
export type WebhookEventRow = typeof billingWebhookEvents.$inferSelect;
export type CheckoutRow = typeof billingCheckouts.$inferSelect;
export type BillingPurchaseRow = typeof billingPurchases.$inferSelect;
export type BillingCustomerRow = typeof billingCustomers.$inferSelect;
