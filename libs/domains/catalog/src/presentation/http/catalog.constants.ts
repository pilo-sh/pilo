export const CATALOG_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  sessionInvalid: 'SESSION_INVALID',
  accessPending: 'ACCESS_PENDING',
  forbidden: 'FORBIDDEN',
  organizationNotFound: 'ORGANIZATION_NOT_FOUND',
  offerNotFound: 'OFFER_NOT_FOUND',
  offerKeyTaken: 'OFFER_KEY_TAKEN',
  offerInUse: 'OFFER_IN_USE',
  revisionNotFound: 'REVISION_NOT_FOUND',
  priceNotFound: 'PRICE_NOT_FOUND',
  subscriptionNotFound: 'SUBSCRIPTION_NOT_FOUND',
  subscriptionEnded: 'SUBSCRIPTION_ENDED',
  purchaseNotFound: 'PURCHASE_NOT_FOUND',
  planAlreadyActive: 'PLAN_ALREADY_ACTIVE',
} as const;

export const ORGANIZATION_ID_PREFIX = 'org';
export const ORGANIZATION_ID_EXAMPLE = 'org_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const SUBSCRIPTION_ID_EXAMPLE = 'sub_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PURCHASE_ID_EXAMPLE = 'pur_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PRICE_ID_EXAMPLE = 'prc_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const OFFER_KEY_EXAMPLE = 'PRO';
