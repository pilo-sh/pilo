import type {
  catalogAllocations,
  catalogMarkets,
  catalogProductGroups,
  catalogProductTranslations,
  catalogProductRevisions,
  catalogProducts,
  catalogPrices,
  catalogSettings,
  purchases,
  subscriptions,
} from './catalog.schema.js';

// Pending change as stored in JSON (dates as ISO strings).
export interface StoredPendingChange {
  productId: string;
  revisionId: string;
  priceId: string;
  quantity: number;
  effectiveAt: string;
}

export type ProductRow = typeof catalogProducts.$inferSelect;
export type ProductRevisionRow = typeof catalogProductRevisions.$inferSelect;
export type PriceRow = typeof catalogPrices.$inferSelect;
export type CatalogSettingsRow = typeof catalogSettings.$inferSelect;
export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type PurchaseRow = typeof purchases.$inferSelect;
export type AllocationRow = typeof catalogAllocations.$inferSelect;
export type ProductGroupRow = typeof catalogProductGroups.$inferSelect;
export type MarketRow = typeof catalogMarkets.$inferSelect;
export type ProductTranslationRow = typeof catalogProductTranslations.$inferSelect;
