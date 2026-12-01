import type {
  CatalogPrice,
  Management,
  OfferRef,
  OrganizationRef,
  PendingChange,
  PurchaseStatus,
} from '@/pages/customers/customers.types';

// The sales section's API shapes (apps/api/openapi.json, /v1/admin/sales/*).

export type SalesSubscriptionStatus = 'active' | 'past_due' | 'ending' | 'ended';

// A filter chip: every status, or one.
export type SalesSubscriptionFilter = SalesSubscriptionStatus | 'all';
export type SalesPurchaseFilter = PurchaseStatus | 'all';

export interface SalesOrganization extends OrganizationRef {
  id: string;
}

export interface SalesSubscription {
  id: string;
  offer: OfferRef;
  revision: number;
  price: CatalogPrice;
  quantity: number;
  management: Management;
  startedAt: string;
  currentPeriod: { start: string; end: string };
  pendingChange: PendingChange | null;
  canceledAt: string | null;
  endsAt: string | null;
  organization: SalesOrganization;
  status: SalesSubscriptionStatus;
  renewsAt: string | null;
  graceEndsAt: string | null;
}

export interface SalesSubscriptionCounts {
  active: number;
  past_due: number;
  ending: number;
  ended: number;
  // Ended in the last 30 days.
  endedRecently: number;
}

export interface SalesPurchase {
  id: string;
  offer: OfferRef;
  revision: number;
  price: CatalogPrice;
  quantity: number;
  status: PurchaseStatus;
  purchasedAt: string;
  refundedAt: string | null;
  organization: SalesOrganization;
  management: Management;
}

export interface SalesPurchaseCounts {
  completed: number;
  refunded: number;
  // Purchased in the last 30 days.
  purchasedRecently: number;
}

export interface SalesPage<Item, Counts> {
  items: Item[];
  pageInfo: { nextCursor: string | null };
  counts: Counts;
}

// What a sales list is filtered by; an empty value filters nothing.
export interface SalesFilters<Status extends string> {
  status: Status | '';
  offer: string;
  q: string;
}
