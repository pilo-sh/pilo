export const EARLY_ACCESS_REQUEST_ID_PREFIX = 'ear';
// A request waits until an admin invites the address.
// `declined` (#522): an admin turned it down; inviting it later is still possible.
export const EARLY_ACCESS_REQUEST_STATUSES = ['pending', 'invited', 'declined'] as const;

// Personal referral code: 8 lowercase Crockford base32 chars.
export const REFERRAL_CODE_LENGTH = 8;
export const REFERRAL_CODE_PATTERN = /^[0-9a-hjkmnp-tv-z]{8}$/;

// Referral link template configured per instance, e.g. `https://example.com/r/{code}`.
export const REFERRAL_CODE_PLACEHOLDER = '{code}';
export const REFERRAL_URL_TEMPLATE_MAX_LENGTH = 500;
export const REFERRAL_URL_PROTOCOLS = ['https:', 'http:'];

// Page of the application where an invited address creates its account, e.g.
// `https://example.com/sign-up`. Linked from the invitation email.
export const SIGN_UP_URL_MAX_LENGTH = 500;

// Codes of the instance's profile whitelist (e.g. FREELANCE, STARTUP).
export const PROFILE_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,49}$/;

export const LOCALE_PATTERN = /^[a-z]{2}(-[A-Z]{2})?$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const EMAIL_MAX_LENGTH = 254;
export const PROJECT_DESCRIPTION_MAX_LENGTH = 2000;
