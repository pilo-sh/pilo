import { ApiError } from '@/lib/api';
import type { StatusTone } from '@/components/patterns/patterns.types';
import type { RouteName } from '@/app/routes.types';
import type {
  BillingUrlField,
  CancellationTiming,
  InvoiceIssuerField,
  PaymentConnectionStatus,
  PaymentPermissionAccess,
  PaymentTabId,
  PriceTaxBehavior,
  ProviderTaxState,
  PublicationOutcome,
  TaxHandling,
  RefundPolicy,
  WebhookEventFilter,
  WebhookEventStatus,
} from './payments.types';

// libs/domains/billing, billing-admin.controller.ts.
export const BILLING_API = {
  provider: '/v1/admin/billing/provider',
  connections: '/v1/admin/billing/provider-configurations',
  prices: '/v1/admin/billing/prices',
  publish: '/v1/admin/billing/prices/publish',
  tax: '/v1/admin/billing/tax',
  providerCatalog: '/v1/admin/billing/provider-catalog',
  providerCatalogImport: '/v1/admin/billing/provider-catalog/import',
  productTaxCodes: '/v1/admin/billing/product-tax-codes',
  webhookEvents: '/v1/admin/billing/webhook-events',
  settings: '/v1/admin/billing/settings',
  catalogProducts: '/v1/admin/catalog/products',
  catalogMarkets: '/v1/admin/catalog/markets',
} as const;

export const BILLING_QUERY_KEYS = {
  all: ['billing'],
  provider: ['billing', 'provider'],
  connections: ['billing', 'connections'],
  prices: ['billing', 'prices'],
  tax: ['billing', 'tax'],
  providerCatalog: ['billing', 'provider-catalog'],
  productTaxCodes: ['billing', 'product-tax-codes'],
  webhookEvents: ['billing', 'webhook-events'],
  settings: ['billing', 'settings'],
  catalogProducts: ['billing', 'catalog-products'],
  catalogMarkets: ['billing', 'catalog-markets'],
} as const;

// The payments pages' tabs, in order.
export const PAYMENT_TABS: readonly { id: PaymentTabId; route: RouteName }[] = [
  { id: 'provider', route: 'paymentSettings' },
  { id: 'prices', route: 'paymentPrices' },
  { id: 'tax', route: 'paymentTax' },
  { id: 'webhooks', route: 'webhookEvents' },
  { id: 'settings', route: 'billingSettings' },
];

// A provider's name, as people know it: not translated. One the console does not know shows by
// its id. The keys are the providers Platform ships with.
export const BILLING_PROVIDER_NAMES: Readonly<Record<string, string>> = { stripe: 'Stripe' };

// Where the webhook path starts in a webhook address (apps/api, /v1/billing/webhooks/{provider}/{key}).
export const WEBHOOK_PATH_PREFIX = '/v1/billing/webhooks/';

export const PAYMENT_SECRET_MAX_LENGTH = 500;
export const PAYMENT_BASE_URL_MAX_LENGTH = 500;

// The access each permission a restricted Stripe key needs (docs/BILLING.md § 7), in the order
// the connect sheet lists them: products and prices written to publish the catalog, tax settings
// read for provider_tax.
export const PAYMENT_PERMISSION_ACCESS: Readonly<Record<string, PaymentPermissionAccess>> = {
  account: 'read',
  products: 'write',
  prices: 'write',
  customers: 'write',
  checkout_sessions: 'write',
  subscriptions: 'write',
  subscription_schedules: 'write',
  coupons: 'write',
  invoices: 'read',
  customer_portal: 'write',
  webhook_endpoints: 'write',
  tax_settings: 'read',
};

// The tax settings' choices (libs/domains/billing, docs/BILLING.md § 5.13).
export const TAX_HANDLINGS: readonly TaxHandling[] = ['none', 'provider_tax', 'merchant_of_record'];
export const PRICE_TAX_BEHAVIORS: readonly PriceTaxBehavior[] = ['exclusive', 'inclusive'];
export const PROVIDER_TAX_TONES: Readonly<Record<ProviderTaxState, StatusTone>> = {
  READY: 'success',
  NOT_CONFIGURED: 'warning',
  UNKNOWN: 'neutral',
};
export const PUBLICATION_OUTCOMES: readonly PublicationOutcome[] = [
  'PUBLISHED',
  'UNCHANGED',
  'SKIPPED',
  'FAILED',
];
// The select's value for « no code of its own »: the default applies.
export const NO_TAX_CODE = '';

// The connect call's refusals the sheet words under its fields.
export const CONNECT_REFUSALS = {
  PROVIDER_CREDENTIALS_REJECTED: 'rejected',
  PROVIDER_CREDENTIALS_INSUFFICIENT: 'insufficient',
  PROVIDER_WEBHOOK_URL_REJECTED: 'urlRejected',
} as const;

export const CONNECTION_STATUS_TONES: Readonly<Record<PaymentConnectionStatus, StatusTone>> = {
  ACTIVE: 'success',
  DISCONNECTED: 'neutral',
  RETIRED: 'neutral',
};

// The fields PRICE_MISMATCH may name (libs/domains/billing, comparable price), in this order.
export const PRICE_MATCH_FIELDS: readonly string[] = [
  'type',
  'currency',
  'amount',
  'interval',
  'intervalCount',
  'active',
];
export const PRICE_MISMATCH = 'PRICE_MISMATCH';
export const EXTERNAL_PRICE_ID_MAX_LENGTH = 255;

// The webhook inbox answers its 100 most recent events.
export const WEBHOOK_EVENTS_PAGE = 100;
// How long after a retry is accepted the inbox is read again: the worker handles it meanwhile.
export const WEBHOOK_RETRY_REFRESH_MS = 3_000;
export const WEBHOOK_EVENT_FILTERS: readonly WebhookEventFilter[] = [
  'ALL',
  'FAILED',
  'RECEIVED',
  'PROCESSED',
  'IGNORED',
];
export const WEBHOOK_EVENT_TONES: Readonly<Record<WebhookEventStatus, StatusTone>> = {
  FAILED: 'danger',
  RECEIVED: 'info',
  PROCESSED: 'success',
  IGNORED: 'neutral',
};
export const WEBHOOK_STATUS_PARAM = 'status';

// The billing policies' choices and limits (libs/domains/billing, billing.constants.ts).
export const REFUND_POLICIES: readonly RefundPolicy[] = [
  'FULL_REFUND_REFUNDS_PURCHASE',
  'RECORD_ONLY',
];
export const CANCELLATION_TIMINGS: readonly CancellationTiming[] = ['END_OF_PERIOD', 'IMMEDIATE'];
export const MAX_GRACE_PERIOD_DAYS = 60;
export const BILLING_URL_FIELDS: readonly BillingUrlField[] = [
  'successUrlTemplate',
  'cancelUrlTemplate',
  'portalReturnUrlTemplate',
  'checkoutLinkUrlTemplate',
];
export const BILLING_URL_MAX_LENGTH = 500;
// The placeholders the return addresses take, as the hints name them.
export const BILLING_URL_PLACEHOLDERS = {
  checkout: '{checkoutId}',
  organization: '{organizationId}',
  token: '{token}',
} as const;

// A form the console refused before sending, worded as the API's own refusal.
// The invoice issuer's fields, in the form's order, and the API's longest values (#509).
export const INVOICE_ISSUER_FIELDS: readonly InvoiceIssuerField[] = [
  'legalName',
  'address',
  'taxId',
  'legalNotice',
];
export const INVOICE_ISSUER_REQUIRED: readonly InvoiceIssuerField[] = ['legalName', 'address'];
export const INVOICE_ISSUER_MAX_LENGTHS: Readonly<Record<InvoiceIssuerField, number>> = {
  legalName: 200,
  address: 500,
  taxId: 50,
  legalNotice: 2000,
};
// The fields typed over several lines.
export const INVOICE_ISSUER_MULTILINE: readonly InvoiceIssuerField[] = ['address', 'legalNotice'];

export const INVALID_FORM = new ApiError({ status: 400, code: 'INVALID_REQUEST', fields: [] });

// Importing from the provider's catalog (docs/BILLING.md § 5.14): products read per page (each
// costs the API a call to the provider), and at most this many prices per import.
export const PROVIDER_CATALOG_PAGE_SIZE = 20;
export const IMPORT_MAX_PRICES = 50;
