export const EARLY_ACCESS_ERROR_CODES = {
  notFound: 'EARLY_ACCESS_REQUEST_NOT_FOUND',
  invalidRequest: 'INVALID_REQUEST',
  profileNotAllowed: 'PROFILE_NOT_ALLOWED',
  profileAlreadyExists: 'PROFILE_ALREADY_EXISTS',
  profileNotFound: 'PROFILE_NOT_FOUND',
  signUpUrlMissing: 'EARLY_ACCESS_SIGN_UP_URL_MISSING',
  alreadyInvited: 'EARLY_ACCESS_REQUEST_ALREADY_INVITED',
} as const;

export const EARLY_ACCESS_REQUEST_ID_EXAMPLE = 'ear_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const REFERRAL_CODE_EXAMPLE = 'k3m9x2pq';
export const REFERRAL_URL_EXAMPLE = 'https://example.com/r/k3m9x2pq';
export const REFERRAL_URL_TEMPLATE_EXAMPLE = 'https://example.com/r/{code}';
export const SIGN_UP_URL_EXAMPLE = 'https://example.com/sign-up';
export const PROFILE_EXAMPLE = 'FREELANCE';
