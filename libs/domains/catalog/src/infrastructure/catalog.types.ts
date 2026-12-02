import type { DatabaseTransaction } from '@pilo/database';
import type { CatalogEvent } from '../domain/catalog.types.js';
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

// Writes the catalog's events into the outbox, in the transaction of the change they report
// (ADR-018 § 3). apps/* implements it with the webhooks domain.
export interface CatalogEventWriter {
  record(tx: DatabaseTransaction, events: CatalogEvent[]): Promise<void>;
}
