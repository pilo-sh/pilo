import type {
  BILLING_PROVIDERS,
  CANCELLATION_TIMINGS,
  GRACE_EXPIRED_OUTCOMES,
  PROVIDER_MODES,
  REFUND_POLICIES,
  WEBHOOK_EVENT_STATUSES,
} from './billing.constants.js';

export type BillingProviderName = (typeof BILLING_PROVIDERS)[number];
export type ProviderMode = (typeof PROVIDER_MODES)[number];
export type GraceExpiredOutcome = (typeof GRACE_EXPIRED_OUTCOMES)[number];
export type RefundPolicy = (typeof REFUND_POLICIES)[number];
export type CancellationTiming = (typeof CANCELLATION_TIMINGS)[number];
export type WebhookEventStatus = (typeof WEBHOOK_EVENT_STATUSES)[number];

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
  // The provider object the event is about: processing re-reads its current state.
  externalObjectId: string | null;
  status: WebhookEventStatus;
  attempts: number;
  lastError: string | null;
  receivedAt: Date;
  processedAt: Date | null;
}
