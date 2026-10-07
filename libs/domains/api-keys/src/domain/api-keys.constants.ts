export const API_KEY_ID_PREFIX = 'key';

// Secret keys look like `sk_<40 random chars>`; the first chars stay visible to identify them.
export const API_KEY_SECRET_PREFIX = 'sk_';
export const API_KEY_RANDOM_LENGTH = 40;
export const API_KEY_VISIBLE_LENGTH = 11;

export const API_KEY_NAME_MAX_LENGTH = 100;

// A runtime key holds at least one scope (ADR-013 § 8).
export const API_KEY_SCOPE_MAX_LENGTH = 64;
