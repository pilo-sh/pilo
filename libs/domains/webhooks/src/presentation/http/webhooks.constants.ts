export const WEBHOOKS_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  urlRefused: 'WEBHOOK_URL_REFUSED',
  endpointNotFound: 'WEBHOOK_ENDPOINT_NOT_FOUND',
  endpointsLimitReached: 'WEBHOOK_ENDPOINTS_LIMIT_REACHED',
} as const;

export const WEBHOOK_ENDPOINT_ID_EXAMPLE = 'whe_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const WEBHOOK_URL_EXAMPLE = 'https://api.example.com/platform/events';
