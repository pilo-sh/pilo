export const BILLING_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  billingNotConfigured: 'BILLING_NOT_CONFIGURED',
  providerNotFound: 'PROVIDER_NOT_FOUND',
  credentialsRejected: 'PROVIDER_CREDENTIALS_REJECTED',
  providerUnavailable: 'PROVIDER_UNAVAILABLE',
  priceNotFound: 'PRICE_NOT_FOUND',
  providerPriceNotFound: 'PROVIDER_PRICE_NOT_FOUND',
  priceMismatch: 'PRICE_MISMATCH',
  priceMappingNotFound: 'PRICE_MAPPING_NOT_FOUND',
  configurationKeyTaken: 'CONFIGURATION_KEY_TAKEN',
  configurationNotFound: 'CONFIGURATION_NOT_FOUND',
  webhookSignatureInvalid: 'WEBHOOK_SIGNATURE_INVALID',
} as const;

export const PROVIDER_EXAMPLE = 'stripe';
export const CONFIGURATION_KEY_EXAMPLE = 'stripe-main';
export const CATALOG_PRICE_ID_EXAMPLE = 'prc_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const EXTERNAL_PRICE_ID_EXAMPLE = 'price_1Q2w3E4r5T6y7U8i';
