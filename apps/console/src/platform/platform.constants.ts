// The routes of the platform's API, under CONSOLE_PLATFORM_URL (docs/CONSOLE_PLATFORM.md).
export const PLATFORM_ROUTES = {
  signUp: '/sign-up',
  signUpCode: '/sign-up/code',
  signUpVerify: '/sign-up/verify',
  signIn: '/sign-in',
  oauthProviders: '/oauth/providers',
  // `:provider` is one of PLATFORM_OAUTH_PROVIDERS.
  oauthStart: '/oauth/:provider/start',
  passwordReset: '/password-reset',
  twoFactorSignIn: '/sign-in/two-factor',
  twoFactorSetup: '/account/two-factor/setup',
  twoFactorEnable: '/account/two-factor/enable',
  twoFactorRecoveryCodes: '/account/two-factor/recovery-codes',
  twoFactorDisable: '/account/two-factor/disable',
  passwordResetInspect: '/password-reset/inspect',
  passwordResetComplete: '/password-reset/complete',
  session: '/session',
  signOut: '/sign-out',
  applications: '/applications',
  consoleSession: '/console-session',
  account: '/account',
  accountPassword: '/account/password',
  accountEmail: '/account/email',
  accountEmailCode: '/account/email/code',
  accountEmailVerify: '/account/email/verify',
  accountDeletion: '/account/deletion',
  identities: '/account/identities',
  // `:provider` is one of PLATFORM_OAUTH_PROVIDERS.
  identityLink: '/account/identities/:provider',
  identityUnlink: '/account/identities/:provider/unlink',
  // `:slug` is the application's (applicationPath).
  applicationDeletion: '/applications/:slug/deletion',
} as const;

// Every reason a call to the platform can fail for, as the console words them. The first ones are
// the contract's error codes; `unavailable` is everything else.
export const PLATFORM_FAILURE_REASONS = [
  'email_taken',
  'invalid',
  'invalid_code',
  'invalid_token',
  'invalid_credentials',
  'blocked',
  'too_many_requests',
  'unauthenticated',
  'slug_taken',
  'no_application',
  'invalid_password',
  'sole_owner',
  'password_not_set',
  'owns_organizations',
  'active_subscriptions',
  'not_found',
  'not_owner',
  'deletion_blocked',
  'password_required',
  'already_linked',
  'not_linked',
  'last_sign_in_method',
  'two_factor_required',
  'two_factor_expired',
  'two_factor_enabled',
  'two_factor_disabled',
  'two_factor_setup_not_started',
  'unavailable',
] as const;

// What a status means when its answer carries no code the contract names: a proxy in front of the
// platform may limit or refuse a call without the platform's body.
export const PLATFORM_STATUS_REASONS: Readonly<Record<number, string>> = {
  401: 'unauthenticated',
  429: 'too_many_requests',
};

export const PLATFORM_RETRY_AFTER_HEADER = 'retry-after';

// The providers a developer may sign in with, when the platform turns them on.
export const PLATFORM_OAUTH_PROVIDERS = ['github', 'google'] as const;
