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
  // Workspaces and their members (docs/CONSOLE_PLATFORM.md → Workspaces). `:workspace`, `:member`
  // and `:invitation` are ids.
  workspaces: '/workspaces',
  workspace: '/workspaces/:workspace',
  members: '/workspaces/:workspace/members',
  member: '/workspaces/:workspace/members/:member',
  invitations: '/workspaces/:workspace/invitations',
  invitation: '/workspaces/:workspace/invitations/:invitation',
  invitationResend: '/workspaces/:workspace/invitations/:invitation/resend',
  invitationInspect: '/invitations/inspect',
  invitationAccept: '/invitations/accept',
  invitationDecline: '/invitations/decline',
  receivedInvitations: '/invitations',
  receivedInvitationAccept: '/invitations/:invitation/accept',
  receivedInvitationDecline: '/invitations/:invitation/decline',
} as const;

// A member's role in a workspace, from the most to the least rights.
export const PLATFORM_WORKSPACE_ROLES = ['owner', 'admin', 'developer'] as const;

// How many members a page of the list holds.
export const PLATFORM_MEMBERS_PAGE_SIZE = 50;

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
  'forbidden',
  'last_owner',
  'already_member',
  'invitation_pending',
  'invitation_expired',
  'email_mismatch',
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
