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
  // The full address registered at the provider; null when the endpoint was made by hand, or
  // for a connection made before the API kept it (#459).
  webhookUrl: string | null;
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
  webhookUrl: string | null;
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
  // A paid one-time checkout gets an invoice from the provider (#509); it needs an issuer.
  oneTimePurchaseInvoices: boolean;
  invoiceIssuer: InvoiceIssuer | null;
  updatedAt: string | null;
}

// Who the invoices name as seller, printed one per line at their foot.
export interface InvoiceIssuer {
  legalName: string;
  address: string;
  taxId: string | null;
  legalNotice: string | null;
}
export type InvoiceIssuerField = keyof InvoiceIssuer;
// The issuer as typed: empty optional fields are sent as null.
export type InvoiceIssuerForm = Record<InvoiceIssuerField, string>;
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

// The provider's own catalog, read to import from it (docs/BILLING.md § 5.14). LINKED: a catalog
// price is linked to it; CREATED_BY_PILO: Pilo published it; NEW: neither.
export type ProviderPriceStatus = 'LINKED' | 'CREATED_BY_PILO' | 'NEW';
export interface ProviderCatalogPrice {
  externalPriceId: string;
  type: 'recurring' | 'one_time';
  // null: no whole unit amount.
  amount: number | null;
  currency: string;
  interval: 'day' | 'week' | 'month' | 'year' | null;
  intervalCount: number;
  active: boolean;
  taxBehavior: 'unspecified' | 'exclusive' | 'inclusive';
  status: ProviderPriceStatus;
  linkedTo: { catalogPriceId: string; productId: string }[];
  importable: boolean;
  // Why it cannot be imported (ALREADY_LINKED, TIERED…), null when it can.
  reason: string | null;
}
export interface ProviderCatalogProduct {
  externalProductId: string;
  name: string;
  description: string | null;
  active: boolean;
  taxCode: string | null;
  merchantOfRecordEligible: boolean | null;
  createdByPilo: boolean;
  // The catalog product it was imported into or published from; null: an import creates one.
  productId: string | null;
  prices: ProviderCatalogPrice[];
}
export interface ProviderCatalogPage {
  items: ProviderCatalogProduct[];
  pageInfo: { nextCursor: string | null };
}

export interface ProviderCatalogImportInput {
  products: { externalProductId: string; prices: { externalPriceId: string }[] }[];
}
export type ImportOutcome = 'IMPORTED' | 'UNCHANGED' | 'SKIPPED' | 'FAILED';
export interface ImportItem {
  externalProductId: string;
  externalPriceId: string;
  outcome: ImportOutcome;
  reason: string | null;
  productId: string | null;
  catalogPriceId: string | null;
  error: { code: string; message: string; details?: { reason?: string } } | null;
}
export interface ImportedProduct {
  externalProductId: string;
  productId: string;
  productKey: string;
  created: boolean;
  taxCode: string | null;
  taxCodeRecorded: boolean;
  merchantOfRecordEligible: boolean | null;
}
export interface ImportReport {
  items: ImportItem[];
  products: ImportedProduct[];
  counts: Record<'imported' | 'unchanged' | 'skipped' | 'failed', number>;
}
