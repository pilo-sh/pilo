// An application's slug, as the instance accepts it: lowercase letters, digits and dashes, 1 to 63
// characters, never a dash first or last. The platform and the instance decide anyway (a word the
// console uses for its own pages is refused there).
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const SLUG_MAX_LENGTH = 63;

// The code a sign-up's email carries.
export const CODE_LENGTH = 6;
export const CODE_PATTERN = /^\d{6}$/;

// What the platform may say went wrong with a GitHub or Google sign-in (`?error=`): any other word
// is `failed`.
export const OAUTH_ERRORS = [
  'cancelled',
  'email_unverified',
  'email_taken',
  'blocked',
  'failed',
] as const;

// The providers' names, as their buttons say them.
export const OAUTH_PROVIDER_NAMES = { github: 'GitHub', google: 'Google' } as const;

// What the platform may say went wrong linking a provider (`?link_error=`): any other word is
// `failed`.
export const LINK_ERRORS = [
  'identity_taken',
  'already_linked',
  'email_unverified',
  'cancelled',
  'failed',
] as const;

// The platform's rules for the page a link returns to: one leading slash, a path alone.
export const RETURN_TO_MAX_LENGTH = 512;
// oxlint-disable-next-line no-control-regex
export const RETURN_TO_FORBIDDEN = /[?#\\\u0000-\u001f\u007f]|^\/\//;

// The developer's sign-in methods, read on the Security page.
export const SIGN_IN_METHODS_QUERY_KEY = ['platform-sign-in-methods'] as const;

// How a sign-in waiting for its second factor ended without a session: it expired, or too many
// wrong codes ended it (docs/CONSOLE_PLATFORM.md → Two-factor).
export const TWO_FACTOR_ENDS = ['expired', 'locked'] as const;

// At or under this many recovery codes left, a sign-in with one of them says to make new ones.
export const LOW_RECOVERY_CODES = 3;

// The name of the file the recovery codes download as.
export const RECOVERY_CODES_FILE = 'pilo-recovery-codes.txt';
