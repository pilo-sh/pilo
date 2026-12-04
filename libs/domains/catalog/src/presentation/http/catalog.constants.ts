export const CATALOG_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  sessionInvalid: 'SESSION_INVALID',
  accessPending: 'ACCESS_PENDING',
  forbidden: 'FORBIDDEN',
  organizationNotFound: 'ORGANIZATION_NOT_FOUND',
  productNotFound: 'PRODUCT_NOT_FOUND',
  productKeyTaken: 'PRODUCT_KEY_TAKEN',
  productInUse: 'PRODUCT_IN_USE',
  revisionNotFound: 'REVISION_NOT_FOUND',
  priceNotFound: 'PRICE_NOT_FOUND',
  subscriptionNotFound: 'SUBSCRIPTION_NOT_FOUND',
  subscriptionEnded: 'SUBSCRIPTION_ENDED',
  subscriptionBillingManaged: 'SUBSCRIPTION_BILLING_MANAGED',
  purchaseNotFound: 'PURCHASE_NOT_FOUND',
  groupAlreadyActive: 'GROUP_ALREADY_ACTIVE',
  groupNotFound: 'PRODUCT_GROUP_NOT_FOUND',
  groupKeyTaken: 'PRODUCT_GROUP_KEY_TAKEN',
  groupInUse: 'PRODUCT_GROUP_IN_USE',
  marketNotFound: 'MARKET_NOT_FOUND',
  marketKeyTaken: 'MARKET_KEY_TAKEN',
  priceCadenceTaken: 'PRICE_CADENCE_TAKEN',
  translationNotFound: 'TRANSLATION_NOT_FOUND',
  salesExportTooLarge: 'SALES_EXPORT_TOO_LARGE',
} as const;

// The columns of the Sales CSV exports (#217), in order.
export const SALES_SUBSCRIPTION_CSV_COLUMNS = [
  'id',
  'organizationId',
  'organizationName',
  'ownerEmail',
  'product',
  'productName',
  'status',
  'management',
  'priceId',
  'amount',
  'currency',
  'interval',
  'intervalCount',
  'quantity',
  'startedAt',
  'currentPeriodStart',
  'currentPeriodEnd',
  'renewsAt',
  'trialEndsAt',
  'canceledAt',
  'endsAt',
  'graceEndsAt',
  'promotionCode',
  'discountPercentOff',
  'discountAmountOff',
  'discountEndsAt',
] as const;
export const SALES_PURCHASE_CSV_COLUMNS = [
  'id',
  'organizationId',
  'organizationName',
  'ownerEmail',
  'product',
  'productName',
  'status',
  'management',
  'priceId',
  'amount',
  'currency',
  'quantity',
  'purchasedAt',
  'refundedAt',
] as const;

export const ORGANIZATION_ID_PREFIX = 'org';
export const ORGANIZATION_ID_EXAMPLE = 'org_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const SUBSCRIPTION_ID_EXAMPLE = 'sub_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PURCHASE_ID_EXAMPLE = 'pur_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PRICE_ID_EXAMPLE = 'prc_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PRODUCT_KEY_EXAMPLE = 'PRO';
export const GROUP_KEY_EXAMPLE = 'main-plan';
export const MARKET_KEY_EXAMPLE = 'FR';
export const LOCALE_EXAMPLE = 'fr-FR';
