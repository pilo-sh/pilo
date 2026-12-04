import type { DateRange } from '@shadcnstack/react/components/range-calendar';
import type { StatusTone } from '@/components/patterns/patterns.types';
import type { PurchaseStatus } from '@/pages/customers/customers.types';
import type {
  SalesCheckoutCounts,
  SalesCheckoutStatus,
  SalesSubscriptionStatus,
} from './sales.types';

export const SALES_API = {
  subscriptions: '/v1/admin/sales/subscriptions',
  purchases: '/v1/admin/sales/purchases',
  checkouts: '/v1/admin/sales/checkouts',
} as const;

// Every sales read starts with this key: a commerce write anywhere refreshes them all.
export const SALES_KEYS = {
  root: ['sales'] as const,
  subscriptions: ['sales', 'subscriptions'] as const,
  purchases: ['sales', 'purchases'] as const,
  checkouts: ['sales', 'checkouts'] as const,
} as const;

// No date range: every creation date.
export const NO_RANGE: DateRange = { start: undefined, end: undefined };

// A subscription's status in the Sales list (libs/domains/catalog, SALES_SUBSCRIPTION_STATUSES),
// in the order of its chips.
export const SALES_SUBSCRIPTION_STATUSES: readonly SalesSubscriptionStatus[] = [
  'active',
  'trialing',
  'past_due',
  'ending',
  'ended',
];
export const SALES_SUBSCRIPTION_TONES: Readonly<Record<SalesSubscriptionStatus, StatusTone>> = {
  active: 'success',
  trialing: 'info',
  past_due: 'danger',
  ending: 'warning',
  ended: 'neutral',
};
// The status dot before a status tile's label, by its tone.
export const SALES_TONE_DOTS: Readonly<Record<StatusTone, string>> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-info',
  neutral: 'bg-muted-foreground/50',
  brand: 'bg-brand',
};
// The fixed line under a subscription status tile, when it has one (« ended » counts its last 30
// days apart).
export const SALES_SUBSCRIPTION_CAPTIONS: Readonly<
  Partial<Record<SalesSubscriptionStatus, string>>
> = {
  trialing: 'sales.subscriptions.captions.trialing',
  past_due: 'sales.subscriptions.captions.past_due',
  ending: 'sales.subscriptions.captions.ending',
};

export const SALES_PURCHASE_STATUSES: readonly PurchaseStatus[] = ['completed', 'refunded'];
export const SALES_PURCHASE_TONES: Readonly<Record<PurchaseStatus, StatusTone>> = {
  completed: 'success',
  refunded: 'neutral',
};
// A checkout's status (libs/domains/billing, CHECKOUT_STATUSES), in the order of its chips and
// figures (the outcome first), with its key in the API's counts.
export const SALES_CHECKOUT_STATUSES: readonly SalesCheckoutStatus[] = [
  'PAID',
  'PENDING',
  'FAILED',
  'EXPIRED',
];
// The fixed line under a checkout figure, when it has one (conversion waits for analytics).
export const SALES_CHECKOUT_CAPTIONS: Readonly<Partial<Record<SalesCheckoutStatus, string>>> = {
  PENDING: 'sales.checkouts.captions.pending',
  FAILED: 'sales.checkouts.captions.failed',
};
export const SALES_CHECKOUT_COUNT_KEYS: Readonly<
  Record<SalesCheckoutStatus, keyof SalesCheckoutCounts>
> = {
  PENDING: 'pending',
  PAID: 'paid',
  FAILED: 'failed',
  EXPIRED: 'expired',
};
export const SALES_CHECKOUT_TONES: Readonly<Record<SalesCheckoutStatus, StatusTone>> = {
  PENDING: 'warning',
  PAID: 'success',
  FAILED: 'danger',
  EXPIRED: 'neutral',
};
