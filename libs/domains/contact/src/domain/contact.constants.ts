export const CONTACT_MESSAGE_ID_PREFIX = 'ctm';

// Codes of the instance's topic whitelist (e.g. PROJECT, PRESS).
export const TOPIC_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,49}$/;

export const NAME_MAX_LENGTH = 120;
export const MESSAGE_MAX_LENGTH = 5000;
export const EMAIL_MAX_LENGTH = 254;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Team addresses notified of each new message (contact settings).
export const MAX_NOTIFICATION_RECIPIENTS = 10;
