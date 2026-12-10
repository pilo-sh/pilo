export const IDENTITY_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  accountAlreadyExists: 'ACCOUNT_ALREADY_EXISTS',
  accountNotFound: 'ACCOUNT_NOT_FOUND',
  accountSuspended: 'ACCOUNT_SUSPENDED',
  accountOwnsOrganizations: 'ACCOUNT_OWNS_ORGANIZATIONS',
  accountHasActiveSubscriptions: 'ACCOUNT_HAS_ACTIVE_SUBSCRIPTIONS',
  invalidCredentials: 'INVALID_CREDENTIALS',
  invalidCurrentPassword: 'INVALID_CURRENT_PASSWORD',
  passwordNotSet: 'PASSWORD_NOT_SET',
  emailNotVerified: 'EMAIL_NOT_VERIFIED',
  invalidCode: 'INVALID_CODE',
  codeExpired: 'CODE_EXPIRED',
  tooManyAttempts: 'TOO_MANY_ATTEMPTS',
  sessionInvalid: 'SESSION_INVALID',
  resetTokenInvalid: 'RESET_TOKEN_INVALID',
  passwordResetNotConfigured: 'PASSWORD_RESET_NOT_CONFIGURED',
  oauthProviderNotConfigured: 'OAUTH_PROVIDER_NOT_CONFIGURED',
  oauthProviderUrlRefused: 'OAUTH_PROVIDER_URL_REFUSED',
  oauthDenied: 'OAUTH_DENIED',
  oauthStateInvalid: 'OAUTH_STATE_INVALID',
  emailAlreadyUsed: 'EMAIL_ALREADY_USED',
  emailChangeNotPending: 'EMAIL_CHANGE_NOT_PENDING',
  oauthEmailRequired: 'OAUTH_EMAIL_REQUIRED',
  oauthFailed: 'OAUTH_FAILED',
  currentPasswordRequired: 'CURRENT_PASSWORD_REQUIRED',
  signInMethodAlreadyLinked: 'SIGN_IN_METHOD_ALREADY_LINKED',
  signInMethodNotLinked: 'SIGN_IN_METHOD_NOT_LINKED',
  providerIdentityInUse: 'PROVIDER_IDENTITY_IN_USE',
  lastSignInMethod: 'LAST_SIGN_IN_METHOD',
} as const;

export const ACCOUNT_ID_EXAMPLE = 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const SESSION_ID_EXAMPLE = 'ses_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const OAUTH_REDIRECT_URI_EXAMPLE = 'https://app.example.com/auth/callback';
export const PASSWORD_RESET_URL_TEMPLATE_EXAMPLE =
  'https://auth.example.com/reset-password?token={token}';
