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
  resetTokenInvalid: 'RESET_TOKEN_INVALID',
  passwordResetNotConfigured: 'PASSWORD_RESET_NOT_CONFIGURED',
} as const;

export const ACCOUNT_ID_EXAMPLE = 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const SESSION_ID_EXAMPLE = 'ses_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PASSWORD_RESET_URL_TEMPLATE_EXAMPLE =
  'https://auth.pilo.sh/reset-password?token={token}';
