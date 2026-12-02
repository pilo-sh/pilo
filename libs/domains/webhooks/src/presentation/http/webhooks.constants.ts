export const WEBHOOKS_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  urlRefused: 'WEBHOOK_URL_REFUSED',
  endpointNotFound: 'WEBHOOK_ENDPOINT_NOT_FOUND',
  endpointsLimitReached: 'WEBHOOK_ENDPOINTS_LIMIT_REACHED',
  endpointDisabled: 'WEBHOOK_ENDPOINT_DISABLED',
  deliveryNotFound: 'WEBHOOK_DELIVERY_NOT_FOUND',
  deliveryPending: 'WEBHOOK_DELIVERY_PENDING',
} as const;

export const WEBHOOK_ENDPOINT_ID_EXAMPLE = 'whe_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const WEBHOOK_URL_EXAMPLE = 'https://api.example.com/platform/events';
export const WEBHOOK_DELIVERY_ID_EXAMPLE = 'whd_01jbz3m2p4r6t8v0x2z4b6d8f0';
export const WEBHOOK_EVENT_ID_EXAMPLE = 'evt_01jbz3m2p4r6t8v0x2z4b6d8e9';
