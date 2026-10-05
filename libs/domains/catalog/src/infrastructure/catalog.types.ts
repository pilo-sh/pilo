import type {
  catalogAllocations,
  catalogOfferRevisions,
  catalogOffers,
  catalogPrices,
  catalogSettings,
  purchases,
  subscriptions,
} from './catalog.schema.js';

// Pending change as stored in JSON (dates as ISO strings).
export interface StoredPendingChange {
  offerId: string;
  revisionId: string;
  priceId: string;
  quantity: number;
  effectiveAt: string;
}

export type OfferRow = typeof catalogOffers.$inferSelect;
export type OfferRevisionRow = typeof catalogOfferRevisions.$inferSelect;
export type PriceRow = typeof catalogPrices.$inferSelect;
export type CatalogSettingsRow = typeof catalogSettings.$inferSelect;
export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type PurchaseRow = typeof purchases.$inferSelect;
export type AllocationRow = typeof catalogAllocations.$inferSelect;
