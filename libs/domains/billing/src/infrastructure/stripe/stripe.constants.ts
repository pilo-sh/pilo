import type { WebhookEventKind } from '../../domain/billing.types.js';

// Stripe events and what they mean for Platform (kinds): the only place their names appear.
export const STRIPE_EVENT_KINDS: Record<string, WebhookEventKind> = {
  'checkout.session.completed': 'CHECKOUT_UPDATED',
  'checkout.session.async_payment_succeeded': 'CHECKOUT_UPDATED',
  'checkout.session.expired': 'CHECKOUT_UPDATED',
  'checkout.session.async_payment_failed': 'CHECKOUT_PAYMENT_FAILED',
  // Renewals paid or failed, cancellations and ends: all re-read the subscription.
  'customer.subscription.updated': 'SUBSCRIPTION_UPDATED',
  'customer.subscription.deleted': 'SUBSCRIPTION_UPDATED',
  'invoice.paid': 'SUBSCRIPTION_UPDATED',
  'invoice.payment_failed': 'SUBSCRIPTION_UPDATED',
};
// Events about an invoice are handled as events about its subscription.
export const STRIPE_INVOICE_EVENTS = ['invoice.paid', 'invoice.payment_failed'];
// A failed renewal Stripe still retries (grace decides the end); an ended subscription.
export const STRIPE_PAST_DUE_STATUSES = ['past_due', 'unpaid', 'paused'];
export const STRIPE_ENDED_STATUSES = ['canceled', 'incomplete_expired'];
// The customer portal configuration this adapter creates and reuses in the SaaS's Stripe
// account, recognised by this metadata (one per cancellation mode). Never the account's
// default one.
export const STRIPE_PORTAL_METADATA_KEY = 'platform_portal';
export const STRIPE_PORTAL_VERSION = 'v1';
export const STRIPE_PORTAL_NAME = 'Platform customer portal';
export const STRIPE_PORTAL_CUSTOMER_UPDATES = [
  'email',
  'address',
  'name',
  'phone',
  'tax_id',
] as const;

// The API version the adapter was written against, pinned so that an account upgrade never
// changes what the adapter reads.
export const STRIPE_API_VERSION = '2026-09-30.endive';
export const STRIPE_SIGNATURE_HEADER = 'stripe-signature';
// A slow or silent Stripe is an unavailable one; the SDK retries idempotent calls itself.
export const STRIPE_TIMEOUT_MS = 15_000;
export const STRIPE_MAX_NETWORK_RETRIES = 2;

// The mode of a key, from its prefix: secret (`sk_`) or restricted (`rk_`) keys only.
export const STRIPE_LIVE_KEY_PREFIXES = ['sk_live_', 'rk_live_'] as const;
export const STRIPE_TEST_KEY_PREFIXES = ['sk_test_', 'rk_test_'] as const;

// The permissions a restricted key needs, named as Stripe's dashboard groups them (ADR-016).
// Reading each resource is probed when the key is connected; a write the key lacks surfaces at
// its first use as the provider's `StripePermissionError`.
export const STRIPE_PERMISSIONS = {
  account: 'account',
  customers: 'customers',
  prices: 'prices',
  checkoutSessions: 'checkout_sessions',
  subscriptions: 'subscriptions',
  subscriptionSchedules: 'subscription_schedules',
  customerPortal: 'customer_portal',
  coupons: 'coupons',
  webhookEndpoints: 'webhook_endpoints',
} as const;

// The coupons this adapter creates for Platform's discounts (ADR-017 § 2): one per discount in
// an account, with an id derived from the discount's and recognised by this metadata. Stripe
// limits a coupon's name to 40 characters.
export const STRIPE_COUPON_ID_PREFIX = 'platform_';
export const STRIPE_COUPON_METADATA_KEY = 'platform_discount';
export const STRIPE_COUPON_NAME_MAX_LENGTH = 40;
export const STRIPE_RESOURCE_EXISTS = 'resource_already_exists';
export const STRIPE_COUPON_DURATIONS = {
  ONCE: 'once',
  REPEATING: 'repeating',
  FOREVER: 'forever',
} as const;

// Recognises the endpoints this adapter creates; it never changes one it did not create.
export const STRIPE_WEBHOOK_METADATA_KEY = 'platform_configuration';
export const STRIPE_WEBHOOK_DESCRIPTION = 'Platform';
