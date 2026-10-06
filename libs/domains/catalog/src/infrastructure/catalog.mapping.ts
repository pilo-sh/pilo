import { CatalogSettings } from '../domain/catalog-settings.js';
import { Market } from '../domain/market.js';
import { OfferGroup } from '../domain/offer-group.js';
import { OfferTranslation } from '../domain/offer-translation.js';
import type {
  AllocationReason,
  AllocationState,
  ChangeTiming,
  GroupSelection,
  OfferKind,
  PendingChange,
  PriceInterval,
  PriceType,
  PurchaseStatus,
  SubscriptionStatus,
} from '../domain/catalog.types.js';
import { OfferRevision } from '../domain/offer-revision.js';
import { Offer } from '../domain/offer.js';
import { Price } from '../domain/price.js';
import { Purchase } from '../domain/purchase.js';
import { Subscription } from '../domain/subscription.js';
import type {
  AllocationRow,
  CatalogSettingsRow,
  MarketRow,
  OfferGroupRow,
  OfferRevisionRow,
  OfferTranslationRow,
  OfferRow,
  PriceRow,
  PurchaseRow,
  StoredPendingChange,
  SubscriptionRow,
} from './catalog.types.js';

export function toOffer(row: OfferRow): Offer {
  return Offer.restore({ ...row, kind: row.kind as OfferKind });
}

export function toRevision(row: OfferRevisionRow): OfferRevision {
  return OfferRevision.restore(row);
}

export function toPrice(row: PriceRow): Price {
  return Price.restore({
    ...row,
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

export function toGroup(row: OfferGroupRow): OfferGroup {
  return OfferGroup.restore({ ...row, selection: row.selection as GroupSelection });
}

export function toMarket(row: MarketRow): Market {
  return Market.restore(row);
}

export function toTranslation(row: OfferTranslationRow): OfferTranslation {
  return OfferTranslation.restore(row);
}

export function toStoredPendingChange(change: PendingChange | null): StoredPendingChange | null {
  return change ? { ...change, effectiveAt: change.effectiveAt.toISOString() } : null;
}

export function toSubscription(row: SubscriptionRow): Subscription {
  return Subscription.restore({
    ...row,
    status: row.status as SubscriptionStatus,
    management: row.management,
    pendingChange: row.pendingChange
      ? { ...row.pendingChange, effectiveAt: new Date(row.pendingChange.effectiveAt) }
      : null,
  });
}

export function toSubscriptionRow(subscription: Subscription): SubscriptionRow {
  const state = subscription.toState();
  return { ...state, pendingChange: toStoredPendingChange(state.pendingChange) };
}

export function toPurchase(row: PurchaseRow): Purchase {
  return Purchase.restore({ ...row, status: row.status as PurchaseStatus });
}

export function toAllocation(row: AllocationRow): AllocationState {
  return { ...row, reason: row.reason as AllocationReason };
}
