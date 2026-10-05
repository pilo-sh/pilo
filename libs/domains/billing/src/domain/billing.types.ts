import type {
  BILLING_PROVIDERS,
  CANCELLATION_TIMINGS,
  GRACE_EXPIRED_OUTCOMES,
  PROVIDER_MODES,
  REFUND_POLICIES,
  WEBHOOK_EVENT_STATUSES,
  CHECKOUT_STATUSES,
  WEBHOOK_EVENT_KINDS,
} from './billing.constants.js';

export type BillingProviderName = (typeof BILLING_PROVIDERS)[number];
export type ProviderMode = (typeof PROVIDER_MODES)[number];
export type GraceExpiredOutcome = (typeof GRACE_EXPIRED_OUTCOMES)[number];
export type RefundPolicy = (typeof REFUND_POLICIES)[number];
export type CancellationTiming = (typeof CANCELLATION_TIMINGS)[number];
export type WebhookEventStatus = (typeof WEBHOOK_EVENT_STATUSES)[number];
export type CheckoutStatus = (typeof CHECKOUT_STATUSES)[number];
export type WebhookEventKind = (typeof WEBHOOK_EVENT_KINDS)[number];

// The SaaS's own account at its payment provider, plugged into its instance. One is active;
// previous ones are kept so that customers and mappings keep their history.
export interface ProviderConfigurationState {
  id: string;
  // Addresses the configuration in its webhook URL (not secret).
  key: string;
  provider: BillingProviderName;
  // The account at the provider, as the provider names it (not secret).
  externalAccountId: string;
  // Ciphertexts (SecretCipher): never returned, never logged.
  apiSecret: string;
  webhookSecret: string;
  // Used for new payments. Every configuration, active or not, keeps its obligations: renewals,
  // failures, refunds and webhook retries of its customers.
  active: boolean;
  createdAt: Date;
  deactivatedAt: Date | null;
}

export interface BillingSettingsState {
  successUrlTemplate: string | null;
  cancelUrlTemplate: string | null;
  portalReturnUrlTemplate: string | null;
  gracePeriodDays: number;
  onGraceExpired: GraceExpiredOutcome;
  refundPolicy: RefundPolicy;
  cancellationTiming: CancellationTiming;
  updatedAt: Date | null;
}

// Settings left out keep their value.
export type BillingSettingsInput = Partial<Omit<BillingSettingsState, 'updatedAt'>>;

// A catalog price as billing needs to compare it with the provider's.
export interface ComparablePrice {
  type: 'recurring' | 'one_time';
  // Minor units (2900 = 29.00).
  amount: number;
  // ISO 4217, upper case.
  currency: string;
  interval: 'month' | 'year' | null;
  intervalCount: number;
  active: boolean;
}

export interface PriceMappingState {
  catalogPriceId: string;
  providerConfigurationId: string;
  externalPriceId: string;
  createdAt: Date;
}

// An end customer of the SaaS at its provider: one per organization and configuration.
export interface BillingCustomerState {
  id: string;
  organizationId: string;
  providerConfigurationId: string;
  externalCustomerId: string;
  email: string | null;
  createdAt: Date;
}

export interface WebhookEventState {
  id: string;
  providerConfigurationId: string;
  externalEventId: string;
  type: string;
  // Platform's meaning of the event; null when Platform has nothing to do with it.
  kind: WebhookEventKind | null;
  // The provider object the event is about: processing re-reads its current state.
  externalObjectId: string | null;
  status: WebhookEventStatus;
  attempts: number;
  lastError: string | null;
  receivedAt: Date;
  processedAt: Date | null;
}

// What was sold, frozen when the checkout is created: a later catalog or mapping change never
// alters it.
export interface SaleSnapshot {
  catalogPriceId: string;
  offerRevisionId: string;
  offerName: string;
  externalPriceId: string;
  // Minor units, for the whole quantity.
  amount: number;
  currency: string;
  quantity: number;
}

export interface CheckoutState extends SaleSnapshot {
  id: string;
  organizationId: string;
  providerConfigurationId: string;
  // The account that asked for it.
  accountId: string;
  status: CheckoutStatus;
  externalSessionId: string | null;
  url: string | null;
  externalPaymentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// The provider's checkout as it stands now, re-read by the worker.
export interface ProviderCheckout {
  externalSessionId: string;
  // Platform's checkout id, given to the provider when the session was created.
  reference: string | null;
  sessionStatus: 'open' | 'complete' | 'expired';
  paymentStatus: 'paid' | 'unpaid' | 'no_payment_required';
  externalPaymentId: string | null;
  amountTotal: number | null;
  currency: string | null;
}

// A confirmed payment and the catalog purchase it bought: one per checkout, per provider
// payment and per catalog purchase.
export interface BillingPurchaseState {
  id: string;
  organizationId: string;
  checkoutId: string;
  providerConfigurationId: string;
  externalPaymentId: string;
  amount: number;
  currency: string;
  // null until the catalog recorded it (a retry completes it).
  catalogPurchaseId: string | null;
  paidAt: Date;
}
