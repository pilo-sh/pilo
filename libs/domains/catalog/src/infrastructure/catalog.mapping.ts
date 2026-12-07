import { withoutApplication } from '@pilo/database';
import { CatalogSettings } from '../domain/catalog-settings.js';
import { Market } from '../domain/market.js';
import { ProductGroup } from '../domain/product-group.js';
import { ProductTranslation } from '../domain/product-translation.js';
import type {
  AllocationReason,
  AllocationState,
  ChangeTiming,
  GroupSelection,
  ProductKind,
  PendingChange,
  PriceInterval,
  PriceType,
  PurchaseStatus,
  SubscriptionStatus,
} from '../domain/catalog.types.js';
import { ProductRevision } from '../domain/product-revision.js';
import { Product } from '../domain/product.js';
import { Price } from '../domain/price.js';
import { Purchase } from '../domain/purchase.js';
import { Subscription } from '../domain/subscription.js';
import type {
  AllocationRow,
  CatalogSettingsRow,
  MarketRow,
  ProductGroupRow,
  ProductRevisionRow,
  ProductTranslationRow,
  ProductRow,
  PriceRow,
  PurchaseRow,
  StoredPendingChange,
  SubscriptionRow,
} from './catalog.types.js';

export function toProduct(row: ProductRow): Product {
  return Product.restore({ ...withoutApplication(row), kind: row.kind as ProductKind });
}

export function toRevision(row: ProductRevisionRow): ProductRevision {
  return ProductRevision.restore(withoutApplication(row));
}

export function toPrice(row: PriceRow): Price {
  return Price.restore({
    ...withoutApplication(row),
    type: row.type as PriceType,
    interval: row.interval as PriceInterval | null,
  });
}

export function toSettings(row: CatalogSettingsRow): CatalogSettings {
  return CatalogSettings.restore({
    primaryGroupId: row.primaryGroupId,
    defaultLocale: row.defaultLocale,
    supportedLocales: row.supportedLocales,
    upgradeTiming: row.upgradeTiming as ChangeTiming,
    downgradeTiming: row.downgradeTiming as ChangeTiming,
    updatedAt: row.updatedAt,
  });
}

export function toGroup(row: ProductGroupRow): ProductGroup {
  return ProductGroup.restore({
    ...withoutApplication(row),
    selection: row.selection as GroupSelection,
  });
}

export function toMarket(row: MarketRow): Market {
  return Market.restore(withoutApplication(row));
}

export function toTranslation(row: ProductTranslationRow): ProductTranslation {
  return ProductTranslation.restore(withoutApplication(row));
}

export function toStoredPendingChange(change: PendingChange | null): StoredPendingChange | null {
  return change ? { ...change, effectiveAt: change.effectiveAt.toISOString() } : null;
}

export function toSubscription(row: SubscriptionRow): Subscription {
  return Subscription.restore({
    ...withoutApplication(row),
    status: row.status as SubscriptionStatus,
    management: row.management,
    pendingChange: row.pendingChange
      ? { ...row.pendingChange, effectiveAt: new Date(row.pendingChange.effectiveAt) }
      : null,
  });
}

export function toSubscriptionRow(
  subscription: Subscription,
): Omit<SubscriptionRow, 'applicationId'> {
  const state = subscription.toState();
  return { ...state, pendingChange: toStoredPendingChange(state.pendingChange) };
}

export function toPurchase(row: PurchaseRow): Purchase {
  return Purchase.restore({ ...withoutApplication(row), status: row.status as PurchaseStatus });
}

export function toAllocation(row: AllocationRow): AllocationState {
  return { ...withoutApplication(row), reason: row.reason as AllocationReason };
}
