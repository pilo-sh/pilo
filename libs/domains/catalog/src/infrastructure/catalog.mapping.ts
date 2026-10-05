import { CatalogSettings } from '../domain/catalog-settings.js';
import type {
  AllocationReason,
  AllocationState,
  ChangeTiming,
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
  OfferRevisionRow,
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
    defaultPlan:
      row.defaultOfferId && row.defaultPriceId
        ? { offerId: row.defaultOfferId, priceId: row.defaultPriceId }
        : null,
    upgradeTiming: row.upgradeTiming as ChangeTiming,
    downgradeTiming: row.downgradeTiming as ChangeTiming,
    updatedAt: row.updatedAt,
  });
}

export function toStoredPendingChange(change: PendingChange | null): StoredPendingChange | null {
  return change ? { ...change, effectiveAt: change.effectiveAt.toISOString() } : null;
}

export function toSubscription(row: SubscriptionRow): Subscription {
  return Subscription.restore({
    ...row,
    offerKind: row.offerKind as OfferKind,
    status: row.status as SubscriptionStatus,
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
