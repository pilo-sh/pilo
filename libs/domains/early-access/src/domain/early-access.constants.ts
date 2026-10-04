export const EARLY_ACCESS_REQUEST_ID_PREFIX = 'ear';

// Profiles a visitor may declare on the public landing (docs/platform-needs.md).
export const PROFILES = ['FREELANCE', 'STARTUP', 'SMB', 'AGENCY', 'CURIOUS'] as const;

// Personal referral code, shared as `acme.example/r/{code}`: 8 lowercase Crockford base32 chars.
export const REFERRAL_CODE_LENGTH = 8;
export const REFERRAL_CODE_PATTERN = /^[0-9a-hjkmnp-tv-z]{8}$/;

export const LOCALE_PATTERN = /^[a-z]{2}(-[A-Z]{2})?$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const EMAIL_MAX_LENGTH = 254;
export const PROJECT_DESCRIPTION_MAX_LENGTH = 2000;
