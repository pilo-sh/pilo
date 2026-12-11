// The payments settings' API shapes (libs/domains/billing, billing-admin.controller.ts; openapi
// /v1/admin/billing/*) and the screens' own types.

export type BillingProviderMode = 'PAYMENT_PROCESSOR' | 'MERCHANT_OF_RECORD';
// CREATED: the instance registered the webhook endpoint itself. MANUAL: the admin gave its
// signing secret.
export type WebhookSource = 'CREATED' | 'MANUAL';

// The active provider connection, as GET /v1/admin/billing/provider answers: secrets never read.
export interface BillingProvider {
  configured: boolean;
  id: string | null;
  key: string | null;
  webhookPath: string | null;
  provider: string | null;
  mode: BillingProviderMode | null;
  externalAccountId: string | null;
  accountName: string | null;
  livemode: boolean | null;
  webhookSource: WebhookSource | null;
}

// PUT /v1/admin/billing/provider (ADR-016): one key, and either the public base URL the instance
// registers its webhook endpoint under, or the signing secret of one made by hand.
export type BillingProviderInput = { provider: string; apiSecret: string } & (
  | { publicBaseUrl: string }
  | { webhookSecret: string }
);

export type PaymentPermissionAccess = 'read' | 'write';
export type PaymentConnectionStatus = 'ACTIVE' | 'DISCONNECTED' | 'RETIRED';

export interface PaymentUsage {
  subscriptions: number;
  checkouts: number;
}

// One provider configuration, as GET /v1/admin/billing/provider-configurations lists it.
export interface PaymentConnection {
  id: string;
  key: string;
  status: PaymentConnectionStatus;
  webhookPath: string;
  provider: string;
  externalAccountId: string;
  accountName: string | null;
  livemode: boolean;
  webhookSource: WebhookSource;
  usage: PaymentUsage;
  createdAt: string;
  deactivatedAt: string | null;
  retiredAt: string | null;
}

// A retirement's answer: the endpoint is left at the provider when its key was already revoked.
export interface RetiredPaymentConnection extends PaymentConnection {
  webhookEndpointLeft: boolean;
}

// A catalog price, as GET /v1/admin/catalog/products lists it: amounts in minor units.
export type PriceType = 'recurring' | 'one_time';
export type PriceInterval = 'month' | 'year';
export interface CatalogPrice {
  id: string;
  market: string | null;
  type: PriceType;
  amount: number;
  currency: string;
  interval: PriceInterval | null;
  intervalCount: number;
  active: boolean;
}

// What the prices page reads of a product and a market.
export interface CatalogProductSummary {
  id: string;
  key: string;
  name: string;
  active: boolean;
  prices: CatalogPrice[];
}
export interface CatalogMarketSummary {
  key: string;
  name: string;
}

// CREATED: Pilo published the catalog price and created the provider's price. MANUAL: an admin
// linked a price that existed at the provider.
export type PriceMappingOrigin = 'CREATED' | 'MANUAL';
// What a provider's price says about tax; null for a link made before Pilo read it.
export type ProviderPriceTaxBehavior = 'unspecified' | 'exclusive' | 'inclusive';

// A catalog price linked to the provider's price, as GET /v1/admin/billing/prices answers.
export interface PriceMapping {
  catalogPriceId: string;
  providerConfigurationId: string;
  externalPriceId: string;
  origin: PriceMappingOrigin;
  taxBehavior: ProviderPriceTaxBehavior | null;
  createdAt: string;
}

// What publishing one catalog price did (POST /v1/admin/billing/prices/publish).
export type PublicationOutcome = 'PUBLISHED' | 'UNCHANGED' | 'SKIPPED' | 'FAILED';
export interface PublicationItem {
  catalogPriceId: string;
  productId: string;
  outcome: PublicationOutcome;
  reason: 'INACTIVE' | 'LINKED_MANUALLY' | null;
  mapping: PriceMapping | null;
  // The error publishing this price alone would have answered.
  error: { code: string; message: string; details?: Record<string, unknown> } | null;
}
export interface PublicationReport {
  items: PublicationItem[];
  counts: Record<'published' | 'unchanged' | 'skipped' | 'failed', number>;
}

// Who sells, and what the checkout asks the provider about tax (docs/BILLING.md § 5.13).
export type TaxHandling = 'none' | 'provider_tax' | 'merchant_of_record';
// Tax added to the catalog prices, or included in them.
export type PriceTaxBehavior = 'exclusive' | 'inclusive';
export type ProviderTaxState = 'READY' | 'NOT_CONFIGURED' | 'UNKNOWN';

// GET /v1/admin/billing/tax: the active connection's setting, and what the provider says now.
export interface TaxSettings {
  providerConfigurationId: string;
  taxHandling: TaxHandling;
  priceTaxBehavior: PriceTaxBehavior | null;
  provider: { state: ProviderTaxState; missing: string[] };
  conflictingPriceIds: string[];
}
export interface TaxSettingsInput {
  taxHandling: TaxHandling;
  priceTaxBehavior?: PriceTaxBehavior;
  republish?: boolean;
}

// A product tax code the provider knows, and whether it may be sold by a merchant of record.
export interface KnownTaxCode {
  code: string;
  name: string;
  merchantOfRecordEligible: boolean;
}
// GET /v1/admin/billing/product-tax-codes.
export interface ProductTaxCodes {
  provider: string;
  defaultTaxCode: string | null;
  products: { productId: string; taxCode: string }[];
  known: KnownTaxCode[];
}

// One row of the prices page.
export interface PriceRow {
  price: CatalogPrice;
  productName: string;
  productKey: string;
  productId: string;
  marketName: string | undefined;
  mapping: PriceMapping | undefined;
}

export type WebhookEventStatus = 'RECEIVED' | 'PROCESSED' | 'IGNORED' | 'FAILED';
export type WebhookEventFilter = WebhookEventStatus | 'ALL';

// A webhook event, as GET /v1/admin/billing/webhook-events answers: contents are not kept.
export interface WebhookEvent {
  id: string;
  externalEventId: string;
  type: string;
  status: WebhookEventStatus;
  attempts: number;
  lastError: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export type RefundPolicy = 'FULL_REFUND_REFUNDS_PURCHASE' | 'RECORD_ONLY';
export type CancellationTiming = 'END_OF_PERIOD' | 'IMMEDIATE';

// The billing policies, as GET /v1/admin/billing/settings answers.
export interface BillingSettings {
  successUrlTemplate: string | null;
  cancelUrlTemplate: string | null;
  portalReturnUrlTemplate: string | null;
  // Where a checkout link points in the SaaS's app; contains {token}.
  checkoutLinkUrlTemplate: string | null;
  gracePeriodDays: number;
  refundPolicy: RefundPolicy;
  cancellationTiming: CancellationTiming;
  updatedAt: string | null;
}
// PUT /v1/admin/billing/settings: settings left out keep their value.
export type BillingSettingsInput = Partial<Omit<BillingSettings, 'updatedAt'>>;
export type BillingUrlField =
  | 'successUrlTemplate'
  | 'cancelUrlTemplate'
  | 'portalReturnUrlTemplate'
  | 'checkoutLinkUrlTemplate';

// The payments pages' tabs.
export type PaymentTabId = 'provider' | 'prices' | 'tax' | 'webhooks' | 'settings';

// What the provider refused when connecting, shown under the fields.
export type ConnectRefusal = 'rejected' | 'insufficient' | 'urlRejected';

export interface ConnectForm {
  apiSecret: string;
  publicBaseUrl: string;
  manual: boolean;
  webhookSecret: string;
}

export interface ItemsAnswer<T> {
  items: T[];
}
