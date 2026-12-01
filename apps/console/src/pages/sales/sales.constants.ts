import type { StatusTone } from '@/components/patterns/patterns.types';
import type { PurchaseStatus } from '@/pages/customers/customers.types';
import type { SalesSubscriptionStatus } from './sales.types';

export const SALES_API = {
  subscriptions: '/v1/admin/sales/subscriptions',
  purchases: '/v1/admin/sales/purchases',
} as const;

// Every sales read starts with this key: a commerce write anywhere refreshes them all.
export const SALES_KEYS = {
  root: ['sales'] as const,
  subscriptions: ['sales', 'subscriptions'] as const,
  purchases: ['sales', 'purchases'] as const,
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

export const SALES_PURCHASE_STATUSES: readonly PurchaseStatus[] = ['completed', 'refunded'];
export const SALES_PURCHASE_TONES: Readonly<Record<PurchaseStatus, StatusTone>> = {
  completed: 'success',
  refunded: 'neutral',
};
export const SALES_PURCHASE_CARDS = ['purchasedRecently', 'completed', 'refunded'] as const;
