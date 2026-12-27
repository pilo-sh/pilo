import type { JobDefinition } from '@pilo/jobs';
import type { TrustedErrorClass } from '@pilo/redaction';
import {
  BillingNotConfiguredError,
  ProviderCredentialsRejectedError,
  ProviderCredentialsInsufficientError,
  WebhookUrlRejectedError,
  ProviderUnavailableError,
  ConfigurationKeyTakenError,
  ConfigurationNotFoundError,
  ConfigurationActiveError,
  ConfigurationInUseError,
  ConfigurationRetiredError,
  CatalogPriceNotFoundError,
  ProviderPriceNotFoundError,
  PriceMismatchError,
  PriceMappingNotFoundError,
  SubscriptionNotFoundError,
  CheckoutNotFoundError,
  NotPayableError,
  CheckoutMismatchError,
  OrganizationNotFoundError,
  PersonNotAuthenticatedError,
  AccessPendingError,
  PermissionDeniedError,
  WebhookSignatureError,
  UnknownProviderError,
  ChangeNotAllowedError,
  ProviderPriceNotMappedError,
  BillingPortalNotConfiguredError,
  NoBillingCustomerError,
  PriceNotRepresentableError,
  ProviderObjectConflictError,
  ProductTaxCodeInvalidError,
  PriceTaxBehaviorMismatchError,
  ProductTaxCodeRequiredError,
  CatalogEntryRefusedError,
  CatalogProductNotFoundError,
} from '../domain/errors.js';
import type { CatalogEntryRefusal, PriceImportRefusal } from '../domain/billing.types.js';
import type {
  CatalogPriceField,
  PaymentGraceJob,
  ProcessWebhookEventJob,
  SyncProviderProductJob,
  SyncSubscriptionJob,
} from './billing.types.js';

export const PROVIDER_CONFIGURATION_REPOSITORY = Symbol('PROVIDER_CONFIGURATION_REPOSITORY');
export const BILLING_SETTINGS_REPOSITORY = Symbol('BILLING_SETTINGS_REPOSITORY');
export const PRICE_MAPPING_REPOSITORY = Symbol('PRICE_MAPPING_REPOSITORY');
export const DISCOUNT_REPOSITORY = Symbol('DISCOUNT_REPOSITORY');
export const CHECKOUT_LINK_REPOSITORY = Symbol('CHECKOUT_LINK_REPOSITORY');
export const WEBHOOK_EVENT_REPOSITORY = Symbol('WEBHOOK_EVENT_REPOSITORY');
export const PROVIDER_PRODUCT_REPOSITORY = Symbol('PROVIDER_PRODUCT_REPOSITORY');
export const PRODUCT_TAX_CODE_REPOSITORY = Symbol('PRODUCT_TAX_CODE_REPOSITORY');
export const IMPORTED_PRODUCT_REPOSITORY = Symbol('IMPORTED_PRODUCT_REPOSITORY');
export const BILLING_PROVIDERS_REGISTRY = Symbol('BILLING_PROVIDERS_REGISTRY');

// Ports implemented by apps/api with the catalog, identity and organizations domains.
export const BILLING_CATALOG_PRICES = Symbol('BILLING_CATALOG_PRICES');
export const BILLING_CATALOG_PRODUCTS = Symbol('BILLING_CATALOG_PRODUCTS');
// The catalog's products and prices as a provider is told about them (#437).
export const BILLING_CATALOG_PUBLICATIONS = Symbol('BILLING_CATALOG_PUBLICATIONS');
// The catalog, written through its own use cases when a provider's products are imported (#437).
export const BILLING_CATALOG_DRAFTS = Symbol('BILLING_CATALOG_DRAFTS');
// The catalog's description of a price, for checkout links (ADR-017 § 4).
export const BILLING_CATALOG_OFFERS = Symbol('BILLING_CATALOG_OFFERS');
export const BILLING_CATALOG_SALES = Symbol('BILLING_CATALOG_SALES');
export const BILLING_CATALOG_FULFILMENT = Symbol('BILLING_CATALOG_FULFILMENT');
export const BILLING_PERSON_RESOLVER = Symbol('BILLING_PERSON_RESOLVER');
export const BILLING_ORGANIZATION_DIRECTORY = Symbol('BILLING_ORGANIZATION_DIRECTORY');
export const BILLING_CUSTOMER_DIRECTORY = Symbol('BILLING_CUSTOMER_DIRECTORY');

// The admin's Sales list of checkouts: page size, and how many organizations a search names at
// most (a broader one is refined by the admin), like the catalog's Sales lists.
export const SALES_CHECKOUT_LIST_LIMITS = { default: 50, max: 100 } as const;
// A Sales export holds at most this many rows (#217): narrow the dates beyond.
export const SALES_EXPORT_MAX_ROWS = 10_000;
export const SALES_ORGANIZATION_SEARCH_LIMIT = 100;
export const SALES_STORE = Symbol('SALES_STORE');
export const REVENUE_READER = Symbol('REVENUE_READER');

// The admin analytics (#181): the periods it reads, compared with the previous period of the same
// length; day buckets, month buckets over 12 months. Dates are UTC.
export const ANALYTICS_PERIODS = ['today', '7d', '30d', '3m', '12m'] as const;
export const ANALYTICS_PERIOD_DAYS = { today: 1, '7d': 7, '30d': 30, '3m': 90 } as const;
export const ANALYTICS_MONTHS = 12;
export const ANALYTICS_DEFAULT_PERIOD = '30d';
// A custom range (#543): UTC dates, both included, read in buckets of a day, an ISO week (from
// Monday) or a calendar month; the first and last buckets may be partial.
export const ANALYTICS_INTERVALS = ['day', 'week', 'month'] as const;
// Without an interval, ranges up to this many days are read by day, longer ones by month.
export const ANALYTICS_DAY_INTERVAL_MAX_DAYS = 92;
export const ANALYTICS_MAX_RANGE_DAYS = 1827;
export const ANALYTICS_MAX_BUCKETS = 400;
export const ANALYTICS_MAX_PRODUCTS = 20;

export const BILLING_PERMISSION = 'billing.manage';

// The provider retries undelivered webhooks for days; processing failures are retried here
// with backoff for about an hour, then stay FAILED in the inbox for the admin to see.
// Billing errors whose messages are fixed by the code (provider codes, ids, field names; never a
// provider's text or a secret): a webhook's lastError and a failed job keep them (#70). Any other
// error is described without its message.
export const BILLING_TRUSTED_ERRORS: readonly TrustedErrorClass[] = [
  BillingNotConfiguredError,
  ProviderCredentialsRejectedError,
  ProviderCredentialsInsufficientError,
  WebhookUrlRejectedError,
  ProviderUnavailableError,
  ConfigurationKeyTakenError,
  ConfigurationNotFoundError,
  ConfigurationActiveError,
  ConfigurationInUseError,
  ConfigurationRetiredError,
  CatalogPriceNotFoundError,
  ProviderPriceNotFoundError,
  PriceMismatchError,
  PriceMappingNotFoundError,
  SubscriptionNotFoundError,
  CheckoutNotFoundError,
  NotPayableError,
  CheckoutMismatchError,
  OrganizationNotFoundError,
  PersonNotAuthenticatedError,
  AccessPendingError,
  PermissionDeniedError,
  WebhookSignatureError,
  UnknownProviderError,
  ChangeNotAllowedError,
  ProviderPriceNotMappedError,
  BillingPortalNotConfiguredError,
  NoBillingCustomerError,
  PriceNotRepresentableError,
  ProviderObjectConflictError,
  ProductTaxCodeInvalidError,
];

export const PROCESS_WEBHOOK_EVENT_JOB: JobDefinition<ProcessWebhookEventJob> = {
  name: 'billing.process-webhook-event',
  retryLimit: 8,
  retryDelaySeconds: 30,
  retryBackoff: true,
  expireInSeconds: 120,
  trustedErrors: BILLING_TRUSTED_ERRORS,
};
export const WEBHOOK_EVENTS_PAGE_SIZE = 100;

// Wakes the PAYMENT_GRACE_EXPIRED action up at its deadline (a pg-boss delayed job); the action
// row stays the business truth, so a late or repeated job is a no-op.
export const PAYMENT_GRACE_JOB: JobDefinition<PaymentGraceJob> = {
  name: 'billing.payment-grace-expired',
  retryLimit: 8,
  retryDelaySeconds: 60,
  retryBackoff: true,
  expireInSeconds: 120,
  trustedErrors: BILLING_TRUSTED_ERRORS,
};

// Lets the worker re-read and converge one subscription (after a cancellation requested through
// the API, which never changes the catalog itself).
export const SYNC_SUBSCRIPTION_JOB: JobDefinition<SyncSubscriptionJob> = {
  name: 'billing.sync-subscription',
  retryLimit: 8,
  retryDelaySeconds: 30,
  retryBackoff: true,
  expireInSeconds: 120,
  trustedErrors: BILLING_TRUSTED_ERRORS,
};

// Brings what Pilo published at the provider for one catalog product to what the catalog says
// now (#437): its name, description, tax code and availability, and the availability of its
// prices. Enqueued when the catalog or a tax code changes; it re-reads the catalog, so a late
// or repeated job converges to the same provider objects.
export const SYNC_PROVIDER_PRODUCT_JOB: JobDefinition<SyncProviderProductJob> = {
  name: 'billing.sync-provider-product',
  retryLimit: 8,
  retryDelaySeconds: 30,
  retryBackoff: true,
  expireInSeconds: 120,
  trustedErrors: BILLING_TRUSTED_ERRORS,
};

// What stops the publication of one price without saying anything of the others: the rest of a
// batch goes on. Credentials the provider refuses, or a provider out of reach, stop the batch.
export const PUBLICATION_PRICE_ERRORS: readonly (new (...args: never[]) => Error)[] = [
  PriceMismatchError,
  PriceTaxBehaviorMismatchError,
  PriceNotRepresentableError,
  ProductTaxCodeRequiredError,
  ProductTaxCodeInvalidError,
  ProviderObjectConflictError,
  ProviderPriceNotFoundError,
];

// What stops the import of one provider price without saying anything of the others: the rest
// of the selection goes on. Credentials the provider refuses, or a provider out of reach, stop
// the request; what was imported before stays, and repeating it completes it.
export const IMPORT_PRICE_ERRORS: readonly (new (...args: never[]) => Error)[] = [
  PriceMismatchError,
  PriceTaxBehaviorMismatchError,
  ProviderPriceNotFoundError,
  CatalogEntryRefusedError,
  CatalogProductNotFoundError,
  CatalogPriceNotFoundError,
];

// The provider's products an admin reads before importing: each costs one provider call for its
// prices, made one after the other.
export const PROVIDER_CATALOG_LIST_LIMITS = { default: 20, max: 50 } as const;

// The reason an import answers for each field of a price the catalog refuses (#437).
export const CATALOG_FIELD_REFUSALS: Record<CatalogPriceField, PriceImportRefusal> = {
  amount: 'AMOUNT_UNSUPPORTED',
  currency: 'CURRENCY_UNSUPPORTED',
  interval: 'INTERVAL_UNSUPPORTED',
  intervalCount: 'INTERVAL_COUNT_UNSUPPORTED',
};

// What the catalog refused of an imported price, as the import answers it (`details.reason`).
export const IMPORTED_PRICE_REFUSALS = {
  PRODUCT_NOT_FOUND: 'PRODUCT_NOT_FOUND',
  MARKET_NOT_FOUND: 'MARKET_NOT_FOUND',
  CADENCE_TAKEN: 'PRICE_CADENCE_TAKEN',
  INVALID: 'PRICE_INVALID',
} as const satisfies Record<string, CatalogEntryRefusal>;

// The application of an in-memory configuration no test placed in one (testing.ts).
export const IN_MEMORY_APPLICATION_ID = 'app_in_memory';

// How the admin ranks organizations by money (#532).
export const ORGANIZATION_RANKINGS = ['MRR', 'REVENUE'] as const;
