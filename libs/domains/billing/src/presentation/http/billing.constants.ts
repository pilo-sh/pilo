export const BILLING_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  billingNotConfigured: 'BILLING_NOT_CONFIGURED',
  providerNotFound: 'PROVIDER_NOT_FOUND',
  credentialsRejected: 'PROVIDER_CREDENTIALS_REJECTED',
  credentialsInsufficient: 'PROVIDER_CREDENTIALS_INSUFFICIENT',
  webhookUrlRejected: 'PROVIDER_WEBHOOK_URL_REJECTED',
  providerUnavailable: 'PROVIDER_UNAVAILABLE',
  priceNotFound: 'PRICE_NOT_FOUND',
  providerPriceNotFound: 'PROVIDER_PRICE_NOT_FOUND',
  priceMismatch: 'PRICE_MISMATCH',
  priceMappingNotFound: 'PRICE_MAPPING_NOT_FOUND',
  configurationKeyTaken: 'CONFIGURATION_KEY_TAKEN',
  configurationNotFound: 'CONFIGURATION_NOT_FOUND',
  webhookEventNotFound: 'WEBHOOK_EVENT_NOT_FOUND',
  webhookEventNotFailed: 'WEBHOOK_EVENT_NOT_FAILED',
  configurationActive: 'CONFIGURATION_ACTIVE',
  configurationInUse: 'CONFIGURATION_IN_USE',
  priceNotPayable: 'PRICE_NOT_PAYABLE',
  checkoutNotFound: 'CHECKOUT_NOT_FOUND',
  subscriptionNotFound: 'SUBSCRIPTION_NOT_FOUND',
  changeNotAllowed: 'CHANGE_NOT_ALLOWED',
  portalNotConfigured: 'BILLING_PORTAL_NOT_CONFIGURED',
  noBillingCustomer: 'NO_BILLING_CUSTOMER',
  sessionInvalid: 'SESSION_INVALID',
  accessPending: 'ACCESS_PENDING',
  forbidden: 'FORBIDDEN',
  organizationNotFound: 'ORGANIZATION_NOT_FOUND',
  webhookSignatureInvalid: 'WEBHOOK_SIGNATURE_INVALID',
  discountNotFound: 'DISCOUNT_NOT_FOUND',
  discountArchived: 'DISCOUNT_ARCHIVED',
  promotionCodeNotFound: 'PROMOTION_CODE_NOT_FOUND',
  promotionCodeArchived: 'PROMOTION_CODE_ARCHIVED',
  promotionCodeTaken: 'PROMOTION_CODE_TAKEN',
  promotionCodeInvalid: 'PROMOTION_CODE_INVALID',
  salesExportTooLarge: 'SALES_EXPORT_TOO_LARGE',
  checkoutLinkNotFound: 'CHECKOUT_LINK_NOT_FOUND',
  checkoutLinkArchived: 'CHECKOUT_LINK_ARCHIVED',
  checkoutLinkUnusable: 'CHECKOUT_LINK_UNUSABLE',
  productNotFound: 'PRODUCT_NOT_FOUND',
  priceNotPublishable: 'PRICE_NOT_PUBLISHABLE',
  priceNotRepresentable: 'PRICE_NOT_REPRESENTABLE',
  providerObjectConflict: 'PROVIDER_OBJECT_CONFLICT',
  priceTaxBehaviorMismatch: 'PRICE_TAX_BEHAVIOR_MISMATCH',
  taxNotConfiguredAtProvider: 'TAX_NOT_CONFIGURED_AT_PROVIDER',
  taxBehaviorConflict: 'TAX_BEHAVIOR_CONFLICT',
  productTaxCodeInvalid: 'PRODUCT_TAX_CODE_INVALID',
  productTaxCodeRequired: 'PRODUCT_TAX_CODE_REQUIRED',
  catalogEntryRefused: 'CATALOG_ENTRY_REFUSED',
  analyticsRangeInvalid: 'ANALYTICS_RANGE_INVALID',
  analyticsRangeTooLong: 'ANALYTICS_RANGE_TOO_LONG',
  analyticsIntervalTooFine: 'ANALYTICS_INTERVAL_TOO_FINE',
  analyticsPeriodConflict: 'ANALYTICS_PERIOD_CONFLICT',
} as const;

// The code of each analytics refusal (#543).
export const ANALYTICS_RANGE_ERROR_CODES = {
  RANGE_INVALID: BILLING_ERROR_CODES.analyticsRangeInvalid,
  RANGE_TOO_LONG: BILLING_ERROR_CODES.analyticsRangeTooLong,
  INTERVAL_TOO_FINE: BILLING_ERROR_CODES.analyticsIntervalTooFine,
  PERIOD_CONFLICT: BILLING_ERROR_CODES.analyticsPeriodConflict,
} as const;

export const PROVIDER_EXAMPLE = 'stripe';
export const CONFIGURATION_KEY_EXAMPLE = 'stripe-main';
export const WEBHOOK_URL_EXAMPLE = 'https://api.example.com/v1/billing/webhooks/stripe/stripe-main';
export const WEBHOOK_URL_DESCRIPTION =
  'The address registered at the provider; null when the endpoint was registered by hand or before this field existed.';
export const CONFIGURATION_ID_EXAMPLE = 'bpc_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const WEBHOOK_EVENT_ID_EXAMPLE = 'bwe_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const ORGANIZATION_ID_EXAMPLE = 'org_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const CHECKOUT_ID_EXAMPLE = 'chk_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const SUBSCRIPTION_ID_EXAMPLE = 'bsb_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const ORGANIZATION_ID_PREFIX = 'org';
export const CATALOG_PRICE_ID_EXAMPLE = 'prc_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const EXTERNAL_PRICE_ID_EXAMPLE = 'price_1Q2w3E4r5T6y7U8i';
export const EXTERNAL_PRODUCT_ID_EXAMPLE = 'prod_NZKdYqrwEYx6iK';
export const PRODUCT_TAX_CODE_EXAMPLE = 'txcd_10103001';
export const DISCOUNT_ID_EXAMPLE = 'dsc_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PROMOTION_CODE_ID_EXAMPLE = 'pco_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PRODUCT_ID_EXAMPLE = 'prd_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const CHECKOUT_LINK_ID_EXAMPLE = 'cln_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const CHECKOUT_LINK_TOKEN_EXAMPLE = 'q3Xh9vT2bKp8LmN4rS6wYz1A';
// A token is base64url; anything longer is no token.
export const CHECKOUT_LINK_TOKEN_MAX_LENGTH = 64;

// A typed promotion code longer than this is refused as input; a shorter unknown one is
// PROMOTION_CODE_INVALID (NOT_FOUND).
export const PROMOTION_CODE_INPUT_MAX_LENGTH = 100;

// The columns of the Sales checkouts CSV export (#217), in order.
export const SALES_CHECKOUT_CSV_COLUMNS = [
  'id',
  'organizationId',
  'organizationName',
  'ownerEmail',
  'status',
  'mode',
  'productName',
  'priceId',
  'interval',
  'intervalCount',
  'quantity',
  'amount',
  'currency',
  'promotionCode',
  'discountAmount',
  'trialDays',
  'externalSessionId',
  'externalPaymentId',
  'createdAt',
  'updatedAt',
] as const;
