// Public API of the identity domain: the module, session and account resolution for apps/api
// bridges, and the email notifier port apps/api provides.
export { ChangeAccountAccess } from './application/change-account-access.js';
export { FindAccount } from './application/find-account.js';
export { GetAccounts } from './application/get-accounts.js';
export { GetCurrentSession } from './application/get-current-session.js';
export {
  ACCOUNT_REFERENCES,
  APPLICATION_NAMING,
  IDENTITY_EMAIL_NOTIFIER,
  SIGN_UP_INVITATIONS,
} from './application/identity.constants.js';
export type {
  AccountReferences,
  ApplicationNaming,
  CurrentSession,
  EmailChangeCode,
  EmailChangedNotice,
  IdentityEmailNotifier,
  PasswordChangedNotice,
  PasswordResetLink,
  SignInMethodLinkedNotice,
  SignInMethodUnlinkedNotice,
  SignUpInvitations,
  TwoFactorChangedNotice,
  VerificationCode,
} from './application/identity.types.js';
export type { Account } from './domain/account.js';
export { SessionInvalidError } from './domain/errors.js';
export type {
  AccessLevel,
  AccountDeletionBlock,
  AccountDeletionBlocker,
  EarlyAccessStatus,
} from './domain/identity.types.js';
export { IdentityModule } from './identity.module.js';
export { IDENTITY_EVENT_WRITER } from './infrastructure/identity.constants.js';
export type {
  IdentityEventWriter,
  IdentityOutboundEvent,
} from './infrastructure/identity.types.js';
