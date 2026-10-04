// Public API of the identity domain: the module, session resolution for apps/api bridges, and
// the verification code notifier port apps/api provides.
export { GetCurrentSession } from './application/get-current-session.js';
export { VERIFICATION_CODE_NOTIFIER } from './application/identity.constants.js';
export type {
  CurrentSession,
  VerificationCode,
  VerificationCodeNotifier,
} from './application/identity.types.js';
export type { AccessLevel } from './domain/identity.types.js';
export { IdentityModule } from './identity.module.js';
