import type { z } from 'zod';
import type {
  addPriceSchema,
  salesPurchaseListResponseSchema,
  salesPurchaseExportQuerySchema,
  salesPurchaseQuerySchema,
  salesSubscriptionExportQuerySchema,
  salesSubscriptionListResponseSchema,
  salesSubscriptionQuerySchema,
  browseCatalogQuerySchema,
  listCatalogQuerySchema,
  catalogEntrySchema,
  createGroupSchema,
  createMarketSchema,
  groupResponseSchema,
  marketResponseSchema,
  translationResultSchema,
  translationSchema,
  updateGroupSchema,
  updateMarketSchema,
  allocationResponseSchema,
  cancelSubscriptionSchema,
  catalogSettingsResponseSchema,
  catalogSettingsSchema,
  changeSubscriptionSchema,
  commerceResponseSchema,
  createProductSchema,
  entitlementsResponseSchema,
  migrateRevisionSchema,
  migrationPreviewResponseSchema,
  migrationResultSchema,
  productCustomersResponseSchema,
  productResponseSchema,
  priceResultSchema,
  publishRevisionSchema,
  purchaseResponseSchema,
  revisionResultSchema,
  updatePriceSchema,
  subscribeSchema,
  subscriptionResponseSchema,
  updateProductSchema,
} from './catalog.schemas.js';

export type CreateProductBody = z.output<typeof createProductSchema>;
export type UpdateProductBody = z.output<typeof updateProductSchema>;
export type PublishRevisionBody = z.output<typeof publishRevisionSchema>;
export type MigrateRevisionBody = z.output<typeof migrateRevisionSchema>;
export type AddPriceBody = z.output<typeof addPriceSchema>;
export type UpdatePriceBody = z.output<typeof updatePriceSchema>;
export type CatalogSettingsBody = z.output<typeof catalogSettingsSchema>;
export type SubscribeBody = z.output<typeof subscribeSchema>;
export type ChangeSubscriptionBody = z.output<typeof changeSubscriptionSchema>;
export type CancelSubscriptionBody = z.output<typeof cancelSubscriptionSchema>;
export type ProductResponse = z.infer<typeof productResponseSchema>;
export type RevisionResponse = z.infer<typeof revisionResultSchema>;
export type PriceResponse = z.infer<typeof priceResultSchema>;
export type MigrationResponse = z.infer<typeof migrationResultSchema>;
export type ProductCustomersResponse = z.infer<typeof productCustomersResponseSchema>;
export type MigrationPreviewResponse = z.infer<typeof migrationPreviewResponseSchema>;
export type CatalogSettingsResponse = z.infer<typeof catalogSettingsResponseSchema>;
export type SubscriptionResponse = z.infer<typeof subscriptionResponseSchema>;
export type SalesSubscriptionQuery = z.output<typeof salesSubscriptionQuerySchema>;
export type SalesSubscriptionListResponse = z.infer<typeof salesSubscriptionListResponseSchema>;
export type SalesPurchaseQuery = z.output<typeof salesPurchaseQuerySchema>;
export type SalesSubscriptionExportQuery = z.output<typeof salesSubscriptionExportQuerySchema>;
export type SalesPurchaseExportQuery = z.output<typeof salesPurchaseExportQuerySchema>;
export type SalesPurchaseListResponse = z.infer<typeof salesPurchaseListResponseSchema>;
export type PurchaseResponse = z.infer<typeof purchaseResponseSchema>;
export type AllocationResponse = z.infer<typeof allocationResponseSchema>;
export type EntitlementsResponse = z.infer<typeof entitlementsResponseSchema>;
export type CommerceResponse = z.infer<typeof commerceResponseSchema>;
export type CreateGroupBody = z.output<typeof createGroupSchema>;
export type UpdateGroupBody = z.output<typeof updateGroupSchema>;
export type GroupResponse = z.infer<typeof groupResponseSchema>;
export type CreateMarketBody = z.output<typeof createMarketSchema>;
export type UpdateMarketBody = z.output<typeof updateMarketSchema>;
export type MarketResponse = z.infer<typeof marketResponseSchema>;
export type TranslationBody = z.output<typeof translationSchema>;
export type TranslationResponse = z.infer<typeof translationResultSchema>;
export type BrowseCatalogQuery = z.output<typeof browseCatalogQuerySchema>;
export type ListCatalogQuery = z.output<typeof listCatalogQuerySchema>;
export type CatalogEntryResponse = z.infer<typeof catalogEntrySchema>;
