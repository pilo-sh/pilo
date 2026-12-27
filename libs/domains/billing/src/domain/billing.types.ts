import type {
  BILLING_PROVIDERS,
  COMPARED_PRICE_FIELDS,
  CHECKOUT_LINK_REFUSALS,
  DISCOUNT_DURATIONS,
  DISCOUNT_STATUSES,
  PROMOTION_CODE_REFUSALS,
  REDEMPTION_STATUSES,
  CANCELLATION_TIMINGS,
  PROVIDER_MODES,
  WEBHOOK_SOURCES,
  PROVIDER_CONFIGURATION_STATUSES,
  REFUND_POLICIES,
  WEBHOOK_EVENT_STATUSES,
  CHECKOUT_STATUSES,
  WEBHOOK_EVENT_KINDS,
  BILLING_SUBSCRIPTION_STATUSES,
  CHECKOUT_MODES,
  SCHEDULED_ACTION_STATUSES,
  SCHEDULED_ACTION_TYPES,
  SUBSCRIPTION_END_REASONS,
  CANCELLATION_REASONS,
  PLAN_CHANGE_TIMINGS,
  REVENUE_ENTRY_KINDS,
  BILLING_OUTBOUND_EVENT_TYPES,
  PRICE_MAPPING_ORIGINS,
  CATALOG_ENTRY_REFUSALS,
  IMPORT_OUTCOMES,
  PRICE_IMPORT_REFUSALS,
  PROVIDER_INTERVALS,
  PROVIDER_PRICE_SHAPES,
  PROVIDER_PRICE_STATUSES,
  PRICE_NOT_PUBLISHABLE_REASONS,
  PRICE_TAX_BEHAVIORS,
  PROVIDER_PRICE_TAX_BEHAVIORS,
  PROVIDER_TAX_STATES,
  PUBLICATION_OUTCOMES,
  TAX_HANDLINGS,
} from './billing.constants.js';

export type BillingProviderName = (typeof BILLING_PROVIDERS)[number];
export type ProviderMode = (typeof PROVIDER_MODES)[number];
export type ProviderConfigurationStatus = (typeof PROVIDER_CONFIGURATION_STATUSES)[number];
export type WebhookSource = (typeof WEBHOOK_SOURCES)[number];
export type RefundPolicy = (typeof REFUND_POLICIES)[number];
export type CancellationTiming = (typeof CANCELLATION_TIMINGS)[number];
export type WebhookEventStatus = (typeof WEBHOOK_EVENT_STATUSES)[number];
export type CheckoutStatus = (typeof CHECKOUT_STATUSES)[number];
export type WebhookEventKind = (typeof WEBHOOK_EVENT_KINDS)[number];
export type CheckoutMode = (typeof CHECKOUT_MODES)[number];
export type PlanChangeTiming = (typeof PLAN_CHANGE_TIMINGS)[number];
export type BillingSubscriptionStatus = (typeof BILLING_SUBSCRIPTION_STATUSES)[number];
export type RevenueEntryKind = (typeof REVENUE_ENTRY_KINDS)[number];
export type SubscriptionEndReason = (typeof SUBSCRIPTION_END_REASONS)[number];
export type ScheduledActionType = (typeof SCHEDULED_ACTION_TYPES)[number];
export type ScheduledActionStatus = (typeof SCHEDULED_ACTION_STATUSES)[number];
export type PriceMappingOrigin = (typeof PRICE_MAPPING_ORIGINS)[number];
export type TaxHandling = (typeof TAX_HANDLINGS)[number];
export type PriceTaxBehavior = (typeof PRICE_TAX_BEHAVIORS)[number];
export type ProviderPriceTaxBehavior = (typeof PROVIDER_PRICE_TAX_BEHAVIORS)[number];
export type ProviderTaxState = (typeof PROVIDER_TAX_STATES)[number];
export type PriceNotPublishableReason = (typeof PRICE_NOT_PUBLISHABLE_REASONS)[number];
export type PublicationOutcome = (typeof PUBLICATION_OUTCOMES)[number];

// The SaaS's own account at its payment provider, plugged into its instance. One is active;
// previous ones are kept so that customers and mappings keep their history.
export interface ProviderConfigurationState {
  id: string;
  // Addresses the configuration in its webhook URL (not secret).
  key: string;
  provider: BillingProviderName;
  // The account at the provider, as the provider names it (not secret).
  externalAccountId: string;
  // The account's display name at the provider, when it has one.
  accountName: string | null;
  // Live or test payments: the provider's own mode of the key.
  livemode: boolean;
  // The webhook endpoint Pilo created at the provider (ADR-016); null when the admin gave
  // the signing secret by hand.
  webhookEndpointId: string | null;
  // The full address of that endpoint, as registered at the provider (#459); null when the admin
  // gave the signing secret by hand, or for a configuration connected before it was kept.
  webhookUrl: string | null;
  // Ciphertexts (SecretCipher): never returned, never logged. Erased when retired.
  apiSecret: string | null;
  webhookSecret: string | null;
  // Used for new payments. Every configuration, active or not, keeps its obligations: renewals,
  // failures, refunds and webhook retries of its customers.
  active: boolean;
  createdAt: Date;
  deactivatedAt: Date | null;
  // Retired: no obligation left, secrets erased, its events refused (ADR-016).
  retiredAt: Date | null;
  // How its new checkouts handle tax (#437); a subscription keeps what its checkout asked.
  taxHandling: TaxHandling;
  // Whether tax is added to the catalog's prices or included in them; null with `none`.
  priceTaxBehavior: PriceTaxBehavior | null;
}

// The tax handling of a sale: what its checkout asks of the provider.
export interface SaleTax {
  taxHandling: TaxHandling;
  priceTaxBehavior: PriceTaxBehavior | null;
}

export interface BillingSettingsState {
  successUrlTemplate: string | null;
  cancelUrlTemplate: string | null;
  portalReturnUrlTemplate: string | null;
  // Where a checkout link points in the SaaS's app; `{token}` is replaced (ADR-017 § 4).
  checkoutLinkUrlTemplate: string | null;
  gracePeriodDays: number;
  refundPolicy: RefundPolicy;
  cancellationTiming: CancellationTiming;
  // Whether a paid one-time checkout asks the provider for an invoice (#509); never with a
  // merchant of record, which issues its own.
  oneTimePurchaseInvoices: boolean;
  // The seller's details on those invoices; required to turn them on.
  invoiceIssuer: InvoiceIssuer | null;
  updatedAt: Date | null;
}

// Who sells, as the invoices of one-time purchases print it (#509). `taxId` is printed as
// written (for example `FR12345678901`); `legalNotice` is free text (registration, capital…).
export interface InvoiceIssuer {
  legalName: string;
  address: string;
  taxId: string | null;
  legalNotice: string | null;
}

// Settings left out keep their value.
export type BillingSettingsInput = Partial<Omit<BillingSettingsState, 'updatedAt'>>;

// A catalog price as billing needs to compare it with the provider's.
// One field on which the provider's price says something else than the catalog's (#219).
export interface PriceDifference {
  field: (typeof COMPARED_PRICE_FIELDS)[number];
  catalog: ComparablePrice[keyof ComparablePrice];
  provider: ComparablePrice[keyof ComparablePrice];
}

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

// The provider's price, with what it says about tax (never compared with the catalog, which
// knows no tax: the configuration's tax handling decides what is required of it).
export interface ProviderPrice extends ComparablePrice {
  taxBehavior: ProviderPriceTaxBehavior;
}

export interface PriceMappingState {
  catalogPriceId: string;
  providerConfigurationId: string;
  externalPriceId: string;
  // CREATED: Pilo published the catalog price; MANUAL: the admin linked an existing price.
  origin: PriceMappingOrigin;
  // What the provider's price says about tax; null for a mapping made before Pilo read it.
  taxBehavior: ProviderPriceTaxBehavior | null;
  createdAt: Date;
}

// A provider price a catalog price was mapped to before its mapping was replaced: subscriptions
// still billed with it keep resolving to their catalog price.
export interface RetiredPriceMappingState {
  catalogPriceId: string;
  providerConfigurationId: string;
  externalPriceId: string;
  origin: PriceMappingOrigin;
  retiredAt: Date;
}

// The provider's product Pilo created for a catalog product, in one configuration.
export interface ProviderProductState {
  catalogProductId: string;
  providerConfigurationId: string;
  externalProductId: string;
  createdAt: Date;
  updatedAt: Date;
}

// How a provider classifies what a catalog product is, for tax: the application's default for
// a provider (`catalogProductId` null) or one product's own.
export interface ProductTaxCodeState {
  id: string;
  provider: BillingProviderName;
  catalogProductId: string | null;
  taxCode: string;
  updatedAt: Date;
}

// What a provider can say about tax on the account (READY: tax can be computed).
export interface ProviderTaxStatus {
  state: ProviderTaxState;
  // What the account lacks, in the provider's terms, when NOT_CONFIGURED.
  missing: string[];
}

// A product tax code a provider knows.
export interface ProviderTaxCode {
  code: string;
  name: string;
  // Whether a product carrying it may be sold with the provider as merchant of record.
  merchantOfRecordEligible: boolean;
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
  // Pilo's meaning of the event; null when Pilo has nothing to do with it.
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
  productRevisionId: string;
  productName: string;
  externalPriceId: string;
  // Minor units, for the whole quantity.
  amount: number;
  currency: string;
  quantity: number;
  // How often a subscription is billed (#217): every `intervalCount` months or years; null for
  // a one-time payment.
  interval: 'month' | 'year' | null;
  intervalCount: number | null;
  // The discount a promotion code applied (ADR-017 § 1), frozen with the sale; `amount` is
  // what is charged after it, `discountAmount` what it took off the first payment.
  discountId: string | null;
  promotionCodeId: string | null;
  promotionCode: string | null;
  discountAmount: number;
  // Days of free trial the subscription starts with (#240); null: none. `amount` is then 0:
  // nothing is charged at the checkout.
  trialDays: number | null;
  // The configuration's tax handling when the checkout was created (#437). `amount` is the
  // catalog's: with `exclusive` prices the provider adds tax on top of it, with `inclusive`
  // ones tax is inside it.
  taxHandling: TaxHandling;
  priceTaxBehavior: PriceTaxBehavior | null;
}

export interface CheckoutState extends SaleSnapshot {
  // The tax the provider computed for the payment, known once paid (0 without tax handling).
  taxAmount: number;
  id: string;
  // payment: a one-time price; subscription: a recurring one.
  mode: CheckoutMode;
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
  // Pilo's checkout id, given to the provider when the session was created.
  reference: string | null;
  // Pilo's states, whatever the provider calls them (ADR-010).
  status: 'OPEN' | 'COMPLETE' | 'EXPIRED';
  paymentStatus: 'PAID' | 'UNPAID' | 'NO_PAYMENT_REQUIRED';
  externalPaymentId: string | null;
  // The subscription it created (subscription mode).
  externalSubscriptionId: string | null;
  amountTotal: number | null;
  // The tax inside `amountTotal`, as the provider computed it (0: none).
  amountTax: number;
  currency: string | null;
}

// The provider's subscription as it stands now, re-read by the worker.
export interface ProviderSubscription {
  externalSubscriptionId: string;
  // active: paid and current; past_due: a renewal failed, the provider retries; ended: canceled
  // or expired at the provider.
  status: 'active' | 'past_due' | 'ended' | 'incomplete';
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
  // Why it is canceled, when the customer said so at the provider (#533).
  cancellation?: Cancellation | null;
  // What the provider bills now (one price per subscription).
  externalPriceId: string;
  quantity: number;
  // The current period is paid: a provider may open the next period before collecting it.
  currentPeriodPaid: boolean;
  // The subscription's latest invoice, when the provider has one.
  latestInvoice: ProviderInvoice | null;
  // The end of its free trial, while it is in one (#240).
  trialEndsAt: Date | null;
}

// What a provider collected for a subscription: a renewal, or a change invoiced now.
export interface ProviderInvoice {
  externalInvoiceId: string;
  paid: boolean;
  // Minor units actually paid, tax included.
  amountPaid: number;
  // The tax inside the invoice's total (0: none).
  taxAmount: number;
  // ISO 4217, upper case.
  currency: string;
}

// One line of the revenue journal: append-only, written in the same transaction as the
// transition it records, at most once per deduplication key.
export interface RevenueEntryState {
  id: string;
  organizationId: string;
  providerConfigurationId: string;
  kind: RevenueEntryKind;
  billingSubscriptionId: string | null;
  billingPurchaseId: string | null;
  // ISO 4217, upper case: amounts are never converted.
  currency: string;
  // Minor units collected, net of tax (0 when nothing was paid).
  collected: number;
  // The tax collected with it, which is never revenue (#437).
  tax: number;
  // Change of the monthly recurring revenue, in minor units per month (signed).
  mrrChange: number;
  externalInvoiceId: string | null;
  deduplicationKey: string;
  occurredAt: Date;
}

// An entry before the application gives it an id.
export type RevenueEntryDraft = Omit<RevenueEntryState, 'id'>;

// The provider's current price, as a catalog price (through the configuration's mappings).
export interface BillingPlan {
  catalogPriceId: string;
  quantity: number;
}

// A plan the catalog applies: with the revision sold when billing requested it.
export interface CatalogPlan {
  priceId: string;
  revisionId?: string;
  quantity: number;
}

// A change Pilo asked the provider for, until the provider applies it.
export interface PendingPlanChange extends BillingPlan {
  revisionId: string;
  externalPriceId: string;
  timing: PlanChangeTiming;
  requestedAt: Date;
}

// The financial relation of a paid subscription (ADR-009 § 5): billing is its clock; the catalog
// subscription it drives only applies the periods billing confirms.
export interface BillingSubscriptionState {
  id: string;
  organizationId: string;
  checkoutId: string;
  providerConfigurationId: string;
  externalSubscriptionId: string;
  // null until the catalog started it (a retry completes it).
  catalogSubscriptionId: string | null;
  // The plan the catalog applies; null only for rows written before D4 (adopted on the next
  // convergence).
  catalogPriceId: string | null;
  quantity: number | null;
  pendingChange: PendingPlanChange | null;
  status: BillingSubscriptionStatus;
  // The last period the provider confirmed paid.
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
  // Why it is canceled, when said (#533); cleared when it renews again.
  cancellationReason: CancellationReason | null;
  cancellationComment: string | null;
  // Set when Pilo asked the provider to end it, so the end is attributed correctly.
  endRequestedFor: SubscriptionEndReason | null;
  endReason: SubscriptionEndReason | null;
  endedAt: Date | null;
  // The discount it started with (ADR-017 § 3), kept through plan changes until it ends.
  discount: SubscriptionDiscount | null;
  // The end of the free trial it started with (#240): its first period, until that one ends.
  trialEndsAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

// A discount on a subscription: its value, and when it stops applying (null: FOREVER). It
// applies to the periods that start before `endsAt`.
export type SubscriptionDiscount = DiscountValue & {
  discountId: string;
  endsAt: Date | null;
};

// What a convergence asks the catalog and the scheduler to do, outside billing's lock.
export interface SubscriptionEffects {
  // A new paid period, with the plan it was renewed on when that plan changed.
  advance: { start: Date; end: Date; plan: CatalogPlan | null } | null;
  // A plan changed within the period (IMMEDIATE): applied before any advance.
  change: CatalogPlan | null;
  end: SubscriptionEndReason | null;
  pastDue: boolean;
  recovered: boolean;
}

// Durable business state of a planned action; pg-boss only wakes it up.
export interface ScheduledActionState {
  id: string;
  organizationId: string;
  billingSubscriptionId: string;
  type: ScheduledActionType;
  executeAt: Date;
  status: ScheduledActionStatus;
  deduplicationKey: string;
  createdAt: Date;
  doneAt: Date | null;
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

export type BillingOutboundEventType = (typeof BILLING_OUTBOUND_EVENT_TYPES)[number];

// An event for the outbox: ids and the few routing fields, never personal data (ADR-018 § 2).
export interface BillingOutboundEvent {
  type: BillingOutboundEventType;
  data: Record<string, unknown>;
  occurredAt: Date;
}

export type DiscountDuration = (typeof DISCOUNT_DURATIONS)[number];
export type PromotionCodeRefusal = (typeof PROMOTION_CODE_REFUSALS)[number];
export type RedemptionStatus = (typeof REDEMPTION_STATUSES)[number];
export type DiscountStatus = (typeof DISCOUNT_STATUSES)[number];

// A percentage or a fixed amount in one currency, never both.
export type DiscountValue =
  | { percentOff: number; amountOff: null; currency: null }
  | { percentOff: null; amountOff: number; currency: string };

export type DiscountState = DiscountValue & {
  id: string;
  name: string;
  duration: DiscountDuration;
  // REPEATING only.
  durationMonths: number | null;
  // Catalog products it applies to; empty: every product.
  productIds: string[];
  maxRedemptions: number | null;
  expiresAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export interface DiscountChanges {
  name?: string;
  productIds?: string[];
  maxRedemptions?: number | null;
  expiresAt?: Date | null;
}

export interface PromotionCodeState {
  id: string;
  discountId: string;
  // As the admin wrote it; `codeKey` (upper case) is what is compared.
  code: string;
  codeKey: string;
  maxRedemptions: number | null;
  expiresAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PromotionCodeChanges {
  maxRedemptions?: number | null;
  expiresAt?: Date | null;
}

// What a sale looks like to a promotion code's rules.
export interface PromotionSale {
  productId: string;
  currency: string;
  // Minor units, for the whole quantity, before the discount.
  subtotal: number;
  mode: CheckoutMode;
  // The subscription starts with a free trial.
  trial: boolean;
}

// Paid and pending redemptions, of the discount and of the code.
export interface RedemptionUsage {
  discount: number;
  code: number;
}

// A place a checkout holds on a discount and its code (ADR-017 § 1).
export interface RedemptionState {
  id: string;
  discountId: string;
  promotionCodeId: string;
  checkoutId: string;
  organizationId: string;
  status: RedemptionStatus;
  createdAt: Date;
  updatedAt: Date;
}

// A link an admin shares to buy one catalog price (ADR-017 § 4).
export interface CheckoutLinkState {
  id: string;
  // Random, not a secret: whoever has the link may see the offer.
  token: string;
  name: string;
  catalogPriceId: string;
  // The quantity a checkout from the link starts with.
  quantity: number;
  // Applied in advance; the buyer types nothing.
  promotionCodeId: string | null;
  // Replace the instance's return addresses when set; `{checkoutId}` is replaced.
  successUrlTemplate: string | null;
  cancelUrlTemplate: string | null;
  expiresAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

// Fields left out keep their value; the price never changes.
export type CheckoutLinkChanges = Partial<
  Pick<
    CheckoutLinkState,
    | 'name'
    | 'quantity'
    | 'promotionCodeId'
    | 'successUrlTemplate'
    | 'cancelUrlTemplate'
    | 'expiresAt'
  >
>;

export type CheckoutLinkRefusal = (typeof CHECKOUT_LINK_REFUSALS)[number];

export type ProviderInterval = (typeof PROVIDER_INTERVALS)[number];
export type ProviderPriceShape = (typeof PROVIDER_PRICE_SHAPES)[number];
export type PriceImportRefusal = (typeof PRICE_IMPORT_REFUSALS)[number];
export type ProviderPriceStatus = (typeof PROVIDER_PRICE_STATUSES)[number];
export type ImportOutcome = (typeof IMPORT_OUTCOMES)[number];
export type CatalogEntryRefusal = (typeof CATALOG_ENTRY_REFUSALS)[number];

// A price the provider's account holds, as the provider describes it (#437): whatever made it,
// and whether or not the catalog could hold one that says the same thing.
export interface ProviderCatalogPrice {
  externalPriceId: string;
  type: 'recurring' | 'one_time';
  // Minor units for one unit; null when the price has no such amount (tiers, a fraction of a
  // minor unit, an amount the buyer chooses).
  amount: number | null;
  // ISO 4217, upper case.
  currency: string;
  // null for a one-time price, and for a period the provider names otherwise.
  interval: ProviderInterval | null;
  intervalCount: number;
  active: boolean;
  taxBehavior: ProviderPriceTaxBehavior;
  // It carries the mark Pilo puts on the prices it creates.
  createdByPilo: boolean;
  // What it does beyond an amount per unit, once or per period; null: nothing.
  shape: ProviderPriceShape | null;
}

export interface ProviderCatalogProductDetails {
  externalProductId: string;
  name: string;
  description: string | null;
  active: boolean;
  // How the provider classifies it for tax; null: the account's default.
  taxCode: string | null;
  // It carries the mark Pilo puts on the products it creates.
  createdByPilo: boolean;
}

export interface ProviderCatalogProduct extends ProviderCatalogProductDetails {
  prices: ProviderCatalogPrice[];
}

// The catalog product a provider product was imported into, in one configuration. The provider's
// product stays the admin's: Pilo never changes it.
export interface ImportedProductState {
  providerConfigurationId: string;
  externalProductId: string;
  catalogProductId: string;
  createdAt: Date;
}

export type CancellationReason = (typeof CANCELLATION_REASONS)[number];

// Why a subscription is canceled (#533), said in Pilo or in the provider's portal: both optional.
export interface Cancellation {
  reason: CancellationReason | null;
  comment: string | null;
}

// Why the admin analytics refuse a range (#543).
export type AnalyticsRangeRefusal =
  | 'RANGE_INVALID'
  | 'RANGE_TOO_LONG'
  | 'INTERVAL_TOO_FINE'
  | 'PERIOD_CONFLICT';
