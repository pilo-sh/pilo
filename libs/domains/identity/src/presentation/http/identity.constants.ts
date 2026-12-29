export const IDENTITY_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  avatarNotFound: 'AVATAR_NOT_FOUND',
  imageFormatUnsupported: 'IMAGE_FORMAT_UNSUPPORTED',
  payloadTooLarge: 'PAYLOAD_TOO_LARGE',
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
  sessionNotFound: 'SESSION_NOT_FOUND',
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
  reauthenticationRequired: 'REAUTHENTICATION_REQUIRED',
  signInMethodAlreadyLinked: 'SIGN_IN_METHOD_ALREADY_LINKED',
  signInMethodNotLinked: 'SIGN_IN_METHOD_NOT_LINKED',
  providerIdentityInUse: 'PROVIDER_IDENTITY_IN_USE',
  lastSignInMethod: 'LAST_SIGN_IN_METHOD',
  twoFactorRequired: 'TWO_FACTOR_REQUIRED',
  twoFactorTokenInvalid: 'TWO_FACTOR_TOKEN_INVALID',
  twoFactorAlreadyEnabled: 'TWO_FACTOR_ALREADY_ENABLED',
  twoFactorNotEnabled: 'TWO_FACTOR_NOT_ENABLED',
  twoFactorSetupNotStarted: 'TWO_FACTOR_SETUP_NOT_STARTED',
} as const;

// What every sign-in of an account with two-factor authentication on answers (#432), repeated on
// each of them.
export const TWO_FACTOR_REQUIRED_DESCRIPTION =
  '`TWO_FACTOR_REQUIRED` (403): the account has two-factor authentication on. No session is opened; `details.pendingToken` (valid until `details.expiresAt`, 5 minutes) completes the sign-in with `POST /v1/auth/two-factor`.';
export const RECOVERY_CODE_EXAMPLE = 'K7M2Q-9XWPA';

export const ACCOUNT_ID_EXAMPLE = 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4';
// The RFC 8176 value added to `amr` when two factors were proven (ADR-028 § 3).
export const MFA_AMR = 'mfa';
export const SESSION_ID_EXAMPLE = 'ses_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const OAUTH_REDIRECT_URI_EXAMPLE = 'https://app.example.com/auth/callback';
export const PASSWORD_RESET_URL_TEMPLATE_EXAMPLE =
  'https://auth.example.com/reset-password?token={token}';

export const ACCOUNT_AVATAR_ID_EXAMPLE = 'avt_0123456789abcdefghjkmnpqrstvwxyz012345';

// The visitor's user agent the application forwards with the calls that open a session
// (ADR-028 § 4), beside X-Client-IP.
export const CLIENT_USER_AGENT_HEADER = 'x-client-user-agent';
