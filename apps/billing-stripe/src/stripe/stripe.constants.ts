import type { WireProviderEvent } from '@pilo-platform/billing-provider-protocol';

export const STRIPE_PROVIDER = 'stripe';

// Stripe events and what they mean for Platform (kinds): the only place their names appear.
export const STRIPE_EVENT_KINDS: Record<string, NonNullable<WireProviderEvent['kind']>> = {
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

export const STRIPE_CAPABILITIES = [
  'checkout.redirect',
  'one_time_payments',
  'subscriptions',
  'deferred_subscription_changes',
  'customer_portal',
] as const;
