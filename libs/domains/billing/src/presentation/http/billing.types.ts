import type { z } from 'zod';
import type {
  createDiscountSchema,
  updateDiscountSchema,
  createPromotionCodeSchema,
  checkoutLinkResponseSchema,
  createCheckoutLinkSchema,
  resolvedCheckoutLinkResponseSchema,
  updateCheckoutLinkSchema,
  updatePromotionCodeSchema,
  discountResponseSchema,
  promotionCodeResponseSchema,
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
  salesCheckoutExportQuerySchema,
  salesCheckoutQuerySchema,
  webhookEventResponseSchema,
  webhookEventsQuerySchema,
  publishPricesSchema,
  publicationReportResponseSchema,
  pricePublicationResponseSchema,
  setTaxHandlingSchema,
  taxHandlingResponseSchema,
  setProductTaxCodeSchema,
  productTaxCodesResponseSchema,
  providerCatalogQuerySchema,
  providerCatalogProductResponseSchema,
  importProviderCatalogSchema,
  importReportResponseSchema,
  priceImportResponseSchema,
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
export type SalesCheckoutExportQuery = z.infer<typeof salesCheckoutExportQuerySchema>;
export type SalesCheckoutListResponse = z.infer<typeof salesCheckoutListResponseSchema>;
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
export type AnalyticsResponse = z.infer<typeof analyticsResponseSchema>;

export type CreateDiscountBody = z.output<typeof createDiscountSchema>;
export type UpdateDiscountBody = z.output<typeof updateDiscountSchema>;
export type CreatePromotionCodeBody = z.output<typeof createPromotionCodeSchema>;
export type UpdatePromotionCodeBody = z.output<typeof updatePromotionCodeSchema>;
export type DiscountResponse = z.infer<typeof discountResponseSchema>;
export type PromotionCodeResponse = z.infer<typeof promotionCodeResponseSchema>;

export type CreateCheckoutLinkBody = z.output<typeof createCheckoutLinkSchema>;
export type UpdateCheckoutLinkBody = z.output<typeof updateCheckoutLinkSchema>;
export type CheckoutLinkResponse = z.infer<typeof checkoutLinkResponseSchema>;
export type ResolvedCheckoutLinkResponse = z.infer<typeof resolvedCheckoutLinkResponseSchema>;

export type PublishPricesBody = z.output<typeof publishPricesSchema>;
export type PricePublicationResponse = z.infer<typeof pricePublicationResponseSchema>;
export type PublicationReportResponse = z.infer<typeof publicationReportResponseSchema>;
export type SetTaxHandlingBody = z.output<typeof setTaxHandlingSchema>;
export type TaxHandlingResponse = z.infer<typeof taxHandlingResponseSchema>;
export type SetProductTaxCodeBody = z.output<typeof setProductTaxCodeSchema>;
export type ProductTaxCodesResponse = z.infer<typeof productTaxCodesResponseSchema>;
export type ProviderCatalogQuery = z.output<typeof providerCatalogQuerySchema>;
export type ProviderCatalogProductResponse = z.infer<typeof providerCatalogProductResponseSchema>;
export type ImportProviderCatalogBody = z.output<typeof importProviderCatalogSchema>;
export type PriceImportResponse = z.infer<typeof priceImportResponseSchema>;
export type ImportReportResponse = z.infer<typeof importReportResponseSchema>;
