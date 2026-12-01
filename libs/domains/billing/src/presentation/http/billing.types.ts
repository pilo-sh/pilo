import type { z } from 'zod';
import type {
  billingSettingsResponseSchema,
  billingSettingsSchema,
  billingSubscriptionResponseSchema,
  billingPortalResponseSchema,
  cancelSubscriptionSchema,
  changeSubscriptionSchema,
  checkoutResponseSchema,
  createCheckoutSchema,
  configureProviderSchema,
  priceMappingResponseSchema,
  providerConfigurationResponseSchema,
  providerResponseSchema,
  retiredConfigurationResponseSchema,
  putPriceMappingSchema,
  analyticsQuerySchema,
  analyticsResponseSchema,
  salesCheckoutListResponseSchema,
  salesCheckoutQuerySchema,
  webhookEventResponseSchema,
  webhookEventsQuerySchema,
} from './billing.schemas.js';

export type ConfigureProviderBody = z.output<typeof configureProviderSchema>;
export type BillingSettingsBody = z.output<typeof billingSettingsSchema>;
export type PutPriceMappingBody = z.output<typeof putPriceMappingSchema>;
export type WebhookEventsQuery = z.output<typeof webhookEventsQuerySchema>;
export type ProviderResponse = z.infer<typeof providerResponseSchema>;
export type ProviderConfigurationResponse = z.infer<typeof providerConfigurationResponseSchema>;
export type RetiredConfigurationResponse = z.infer<typeof retiredConfigurationResponseSchema>;
export type BillingSettingsResponse = z.infer<typeof billingSettingsResponseSchema>;
export type PriceMappingResponse = z.infer<typeof priceMappingResponseSchema>;
export type WebhookEventResponse = z.infer<typeof webhookEventResponseSchema>;
export type CreateCheckoutBody = z.output<typeof createCheckoutSchema>;
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;
export type CancelSubscriptionBody = z.output<typeof cancelSubscriptionSchema>;
export type BillingSubscriptionResponse = z.infer<typeof billingSubscriptionResponseSchema>;
export type ChangeSubscriptionBody = z.output<typeof changeSubscriptionSchema>;
export type BillingPortalResponse = z.infer<typeof billingPortalResponseSchema>;
export type SalesCheckoutQuery = z.infer<typeof salesCheckoutQuerySchema>;
export type SalesCheckoutListResponse = z.infer<typeof salesCheckoutListResponseSchema>;
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
export type AnalyticsResponse = z.infer<typeof analyticsResponseSchema>;
