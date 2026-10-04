// Public API of the identity domain: the module, session resolution for apps/api bridges, and
// the email notifier port apps/api provides.
export { GetCurrentSession } from './application/get-current-session.js';
export { IDENTITY_EMAIL_NOTIFIER } from './application/identity.constants.js';
export type {
  CurrentSession,
  IdentityEmailNotifier,
  PasswordResetLink,
  VerificationCode,
} from './application/identity.types.js';
export type { AccessLevel } from './domain/identity.types.js';
export { IdentityModule } from './identity.module.js';
