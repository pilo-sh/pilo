import type {
  SubscriptionCancellation,
  SubscriptionDiscount,
} from '@/pages/customers/customers.types';
import type { StatusTone } from '@/components/patterns/patterns.types';
import type {
  CatalogPrice,
  Management,
  ProductRef,
  OrganizationRef,
  PendingChange,
  PurchaseStatus,
} from '@/pages/customers/customers.types';

// The sales section's API shapes (apps/api/openapi.json, /v1/admin/sales/*).

export type SalesSubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'ending' | 'ended';

// A filter chip: every status, or one.
export type SalesSubscriptionFilter = SalesSubscriptionStatus | 'all';
export type SalesPurchaseFilter = PurchaseStatus | 'all';

export interface SalesOrganization extends OrganizationRef {
  id: string;
}

export interface SalesSubscription {
  id: string;
  product: ProductRef;
  revision: number;
  price: CatalogPrice;
  quantity: number;
  management: Management;
  startedAt: string;
  currentPeriod: { start: string; end: string };
  pendingChange: PendingChange | null;
  canceledAt: string | null;
  cancellation: SubscriptionCancellation | null;
  endsAt: string | null;
  organization: SalesOrganization;
  status: SalesSubscriptionStatus;
  renewsAt: string | null;
  graceEndsAt: string | null;
  // When its free trial ends, null without one.
  trialEndsAt: string | null;
  discount: SubscriptionDiscount | null;
}

export interface SalesSubscriptionCounts {
  active: number;
  trialing: number;
  past_due: number;
  ending: number;
  ended: number;
  // Ended in the last 30 days.
  endedRecently: number;
}

export interface SalesPurchase {
  id: string;
  product: ProductRef;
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
// The created-at range of a sales list: UTC days, `to` excluded ('' for open).
export interface SalesRange {
  from: string;
  to: string;
}
export interface SalesFilters<Status extends string> extends SalesRange {
  status: Status | '';
  product: string;
  q: string;
}

// A checkout opened at the payment provider (/v1/admin/sales/checkouts). PENDING: still payable;
// PAID: confirmed by the provider, which granted the sale.
export type SalesCheckoutStatus = 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED';
export type SalesCheckoutFilter = SalesCheckoutStatus | 'all';
// payment: a one-time price; subscription: a recurring one.
export type SalesCheckoutMode = 'payment' | 'subscription';

export interface SalesCheckout {
  id: string;
  mode: SalesCheckoutMode;
  status: SalesCheckoutStatus;
  productName: string;
  catalogPriceId: string;
  quantity: number;
  // Minor units, for the whole quantity: what is charged, after the discount.
  amount: number;
  currency: string;
  // The promotion code as the admin wrote it, and what it took off (minor units, 0 without).
  promotionCode: string | null;
  discountAmount: number;
  // Free trial days: nothing charged now (amount 0), the card pays when it ends.
  trialDays: number | null;
  // How often a subscription checkout bills; null for a one-time payment.
  interval: 'month' | 'year' | null;
  intervalCount: number | null;
  createdAt: string;
  updatedAt: string;
  organization: SalesOrganization;
  // null when the provider's session could not be opened.
  externalSessionId: string | null;
  // Set once a one-time price is paid.
  externalPaymentId: string | null;
}

// For the same search, whatever the status filter.
export interface SalesCheckoutCounts {
  pending: number;
  paid: number;
  failed: number;
  expired: number;
}

// No product filter on checkouts: a status and an organization search.
export interface SalesCheckoutFilters extends SalesRange {
  status: SalesCheckoutStatus | '';
  q: string;
}

// A status tile above a sales list: the status it filters by (or all), its count from the API
// (undefined while loading), an optional caption and the tone of its dot.
export interface SalesStatusTile<Status extends string> {
  id: Status;
  label: string;
  count?: number | undefined;
  caption?: string | undefined;
  tone?: StatusTone | undefined;
}
