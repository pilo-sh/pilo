// Readable ID prefixes (docs/API.md → IDs) of the records Better Auth creates.
export const ID_PREFIXES = {
  user: 'usr',
  session: 'ses',
  account: 'cred',
  verification: 'ver',
} as const;

// Whether an account may use the product (`WAITLIST` waits for an invitation or a manual grant).
export const ACCESS_LEVELS = ['GRANTED', 'WAITLIST'] as const;
export const DEFAULT_SIGN_UP_ACCESS = 'GRANTED';

// Ways an account can sign in.
export const SIGN_IN_METHODS = ['password', 'google', 'github'] as const;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const LOCALE_PATTERN = /^[a-z]{2}(-[A-Z]{2})?$/;
export const EMAIL_MAX_LENGTH = 254;
export const FIRST_NAME_MAX_LENGTH = 100;
export const AVATAR_URL_MAX_LENGTH = 2048;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// Verification codes: 6 digits, valid 10 minutes, a new one at most every minute.
export const VERIFICATION_CODE_LENGTH = 6;
export const VERIFICATION_CODE_PATTERN = /^\d{6}$/;
export const VERIFICATION_CODE_TTL_SECONDS = 600;
export const VERIFICATION_CODE_RESEND_SECONDS = 60;

// Password reset links: valid 1 hour, built from the instance template, e.g.
// `https://app.example.com/reset-password?token={token}`.
export const PASSWORD_RESET_TTL_SECONDS = 3600;
export const PASSWORD_RESET_TOKEN_PLACEHOLDER = '{token}';
export const PASSWORD_RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
export const URL_TEMPLATE_MAX_LENGTH = 500;
export const URL_TEMPLATE_PROTOCOLS = ['https:', 'http:'];

// Attempt limits (docs/platform-needs.md): 5 wrong passwords → 60 s, 3 wrong codes → 15 min.
export const ATTEMPT_POLICIES = {
  signIn: { scope: 'sign-in', maxFailures: 5, lockSeconds: 60 },
  signUpCode: { scope: 'sign-up-code', maxFailures: 3, lockSeconds: 900 },
} as const;
