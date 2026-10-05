import type {
  billingPriceMappings,
  billingProviderConfigurations,
  billingWebhookEvents,
} from './billing.schema.js';

export type ProviderConfigurationRow = typeof billingProviderConfigurations.$inferSelect;
export type PriceMappingRow = typeof billingPriceMappings.$inferSelect;
export type WebhookEventRow = typeof billingWebhookEvents.$inferSelect;
