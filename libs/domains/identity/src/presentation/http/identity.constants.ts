export const IDENTITY_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  accountAlreadyExists: 'ACCOUNT_ALREADY_EXISTS',
  accountNotFound: 'ACCOUNT_NOT_FOUND',
  invalidCredentials: 'INVALID_CREDENTIALS',
  emailNotVerified: 'EMAIL_NOT_VERIFIED',
  invalidCode: 'INVALID_CODE',
  codeExpired: 'CODE_EXPIRED',
  tooManyAttempts: 'TOO_MANY_ATTEMPTS',
  sessionInvalid: 'SESSION_INVALID',
} as const;

export const ACCOUNT_ID_EXAMPLE = 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const SESSION_ID_EXAMPLE = 'ses_01jbz3k6w0q8m2v4t6y8a0c2e4';
