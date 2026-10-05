export const PROVIDER_CONFIGURATION_ID_PREFIX = 'bpc';
export const BILLING_CUSTOMER_ID_PREFIX = 'bcu';
export const WEBHOOK_EVENT_ID_PREFIX = 'bwe';

// Adapters Platform ships; an instance chooses one (ADR-009 § 8).
export const BILLING_PROVIDERS = ['stripe'] as const;
export const PROVIDER_MODES = ['PAYMENT_PROCESSOR', 'MERCHANT_OF_RECORD'] as const;

export const GRACE_EXPIRED_OUTCOMES = ['CANCEL', 'DOWNGRADE_TO_DEFAULT'] as const;
export const REFUND_POLICIES = ['FULL_REFUND_REFUNDS_PURCHASE', 'RECORD_ONLY'] as const;
export const CANCELLATION_TIMINGS = ['END_OF_PERIOD', 'IMMEDIATE'] as const;
export const DEFAULT_GRACE_PERIOD_DAYS = 7;
export const MAX_GRACE_PERIOD_DAYS = 60;
export const URL_TEMPLATE_MAX_LENGTH = 500;
// Replaced by the checkout id in the return URLs.
export const CHECKOUT_ID_PLACEHOLDER = '{checkoutId}';

export const WEBHOOK_EVENT_STATUSES = ['RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED'] as const;
export const WEBHOOK_ERROR_MAX_LENGTH = 500;
export const SECRET_MAX_LENGTH = 500;
export const EXTERNAL_ID_MAX_LENGTH = 255;

// What a provider price must say exactly like the catalog price it is mapped to.
export const COMPARED_PRICE_FIELDS = [
  'type',
  'currency',
  'amount',
  'interval',
  'intervalCount',
  'active',
] as const;
