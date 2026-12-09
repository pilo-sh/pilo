// An application's slug, as the instance accepts it: lowercase letters, digits and dashes, 1 to 63
// characters, never a dash first or last. The platform and the instance decide anyway (a word the
// console uses for its own pages is refused there).
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const SLUG_MAX_LENGTH = 63;

// The code a sign-up's email carries.
export const CODE_LENGTH = 6;
export const CODE_PATTERN = /^\d{6}$/;
