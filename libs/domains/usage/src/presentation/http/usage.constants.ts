export const USAGE_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  sessionInvalid: 'SESSION_INVALID',
  accessPending: 'ACCESS_PENDING',
  forbidden: 'FORBIDDEN',
  organizationNotFound: 'ORGANIZATION_NOT_FOUND',
  meterNotFound: 'METER_NOT_FOUND',
  meterKeyTaken: 'METER_KEY_TAKEN',
  unknownMeter: 'UNKNOWN_METER',
  sourceNotFound: 'USAGE_SOURCE_NOT_FOUND',
  sourceKeyTaken: 'USAGE_SOURCE_KEY_TAKEN',
  unknownSource: 'UNKNOWN_USAGE_SOURCE',
  sourceForbidden: 'USAGE_SOURCE_FORBIDDEN',
  apiKeyNotFound: 'API_KEY_NOT_FOUND',
  apiKeyAlreadyLinked: 'API_KEY_ALREADY_LINKED',
  eventConflict: 'USAGE_EVENT_CONFLICT',
  creditLimitExceeded: 'CREDIT_LIMIT_EXCEEDED',
  insufficientCredits: 'INSUFFICIENT_CREDITS',
  reservationNotFound: 'RESERVATION_NOT_FOUND',
  unknownReservation: 'UNKNOWN_RESERVATION',
  reservationConflict: 'RESERVATION_CONFLICT',
  reservationClosed: 'RESERVATION_CLOSED',
} as const;

export const ORGANIZATION_ID_PREFIX = 'org';
export const ORGANIZATION_ID_EXAMPLE = 'org_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const METER_KEY_EXAMPLE = 'llm.output_tokens';
export const SOURCE_KEY_EXAMPLE = 'product-backend';
export const RESERVATION_ID_EXAMPLE = 'crs_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const API_KEY_ID_EXAMPLE = 'key_01jbz3k6w0q8m2v4t6y8a0c2e4';
