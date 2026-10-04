// Lowercase Crockford base32: no i, l, o, u (unambiguous, URL-safe).
export const ID_ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
export const ID_TIME_LENGTH = 10;
export const ID_RANDOM_LENGTH = 16;
export const ID_PREFIX_PATTERN = /^[a-z]{2,5}$/;
export const ID_PATTERN = /^[a-z]{2,5}_[0-9a-hjkmnp-tv-z]{26}$/;
