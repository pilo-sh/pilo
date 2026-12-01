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

// A subscription's status in the Sales list (libs/domains/catalog, SALES_SUBSCRIPTION_STATUSES),
// in the order of its chips.
export const SALES_SUBSCRIPTION_STATUSES: readonly SalesSubscriptionStatus[] = [
  'active',
  'past_due',
  'ending',
  'ended',
];
export const SALES_SUBSCRIPTION_TONES: Readonly<Record<SalesSubscriptionStatus, StatusTone>> = {
  active: 'success',
  past_due: 'danger',
  ending: 'warning',
  ended: 'neutral',
};
// The figures above the subscriptions, from the API's counts.
export const SALES_SUBSCRIPTION_CARDS = ['active', 'past_due', 'ending', 'endedRecently'] as const;
// The fixed line under a figure, when it has one (money figures wait for analytics).
// The status dot before a figure's label, by its tone.
export const SALES_TONE_DOTS: Readonly<Record<StatusTone, string>> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-info',
  neutral: 'bg-muted-foreground/50',
  brand: 'bg-brand',
};
// The tone of each figure above the subscriptions.
export const SALES_SUBSCRIPTION_CARD_TONES: Readonly<
  Record<(typeof SALES_SUBSCRIPTION_CARDS)[number], StatusTone>
> = {
  active: 'success',
  past_due: 'danger',
  ending: 'warning',
  endedRecently: 'neutral',
};
export const SALES_SUBSCRIPTION_CAPTIONS: Readonly<
  Partial<Record<(typeof SALES_SUBSCRIPTION_CARDS)[number], string>>
> = {
  past_due: 'sales.subscriptions.captions.past_due',
  ending: 'sales.subscriptions.captions.ending',
};

export const SALES_PURCHASE_STATUSES: readonly PurchaseStatus[] = ['completed', 'refunded'];
export const SALES_PURCHASE_TONES: Readonly<Record<PurchaseStatus, StatusTone>> = {
  completed: 'success',
  refunded: 'neutral',
};
export const SALES_PURCHASE_CARDS = ['purchasedRecently', 'completed', 'refunded'] as const;
// The tone of each figure above the purchases (the recent count is not a status).
export const SALES_PURCHASE_CARD_TONES: Readonly<
  Partial<Record<(typeof SALES_PURCHASE_CARDS)[number], StatusTone>>
> = {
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
