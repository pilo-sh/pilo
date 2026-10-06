// billing-provider-protocol/v1 (ADR-010): what Platform and a billing provider adapter say to
// each other, on the wire. Platform's language only: no provider concept leaves an adapter.
export const PROTOCOL_NAME = 'billing-provider';
export const PROTOCOL_VERSION = 'v1';
// Sent on every request and response; a peer refuses another version.
export const PROTOCOL_HEADER = 'x-billing-provider-protocol';

// Routes of an adapter. Health is unauthenticated (process only); everything else needs the
// adapter's bearer secret.
export const ADAPTER_PATHS = {
  live: '/health/live',
  describe: '/v1/describe',
  operationPrefix: '/v1/operations/',
} as const;

// The operations Platform's journeys use (billing D1–D5), nothing more.
export const OPERATIONS = [
  'verifyCredentials',
  'retrievePrice',
  'createCustomer',
  'createCheckout',
  'retrieveCheckout',
  'retrieveSubscription',
  'changeSubscription',
  'cancelSubscription',
  'createPortalSession',
  'verifyWebhook',
] as const;

export const CAPABILITIES = [
  'checkout.redirect',
  'one_time_payments',
  'subscriptions',
  'deferred_subscription_changes',
  'customer_portal',
] as const;

export const PROTOCOL_ERROR_CODES = [
  // The adapter: the caller is not Platform, or speaks another protocol, or sent nonsense.
  'UNAUTHORIZED',
  'UNSUPPORTED_PROTOCOL',
  'UNKNOWN_OPERATION',
  'INVALID_REQUEST',
  // The provider, translated.
  'CREDENTIALS_REJECTED',
  'WEBHOOK_SIGNATURE_INVALID',
  'PROVIDER_UNAVAILABLE',
] as const;

export const CHECKOUT_MODES = ['payment', 'subscription'] as const;
export const CHECKOUT_STATUSES = ['OPEN', 'COMPLETE', 'EXPIRED'] as const;
export const CHECKOUT_PAYMENT_STATUSES = ['PAID', 'UNPAID', 'NO_PAYMENT_REQUIRED'] as const;
export const SUBSCRIPTION_STATUSES = ['active', 'past_due', 'ended', 'incomplete'] as const;
export const PLAN_CHANGE_TIMINGS = ['IMMEDIATE', 'NEXT_PERIOD'] as const;
export const CANCELLATION_TIMINGS = ['END_OF_PERIOD', 'IMMEDIATE'] as const;
export const WEBHOOK_EVENT_KINDS = [
  'CHECKOUT_UPDATED',
  'CHECKOUT_PAYMENT_FAILED',
  'SUBSCRIPTION_UPDATED',
] as const;
export const PRICE_TYPES = ['recurring', 'one_time'] as const;
export const PRICE_INTERVALS = ['month', 'year'] as const;

export const JSON_SCHEMA_ID = 'https://pilo.sh/schemas/billing-provider/v1.json';
export const JSON_SCHEMA_FILE = 'schemas/billing-provider-v1.json';
