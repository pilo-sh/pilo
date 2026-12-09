export const NOTIFICATIONS_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  notConfigured: 'EMAIL_NOT_CONFIGURED',
  deliveryFailed: 'EMAIL_DELIVERY_FAILED',
  destinationRefused: 'EMAIL_DESTINATION_REFUSED',
  templateNotFound: 'EMAIL_TEMPLATE_NOT_FOUND',
  unknownEmailType: 'UNKNOWN_EMAIL_TYPE',
} as const;

export const EMAIL_TYPE_EXAMPLE = 'contact_message_received';
export const LOCALE_EXAMPLE = 'fr';
