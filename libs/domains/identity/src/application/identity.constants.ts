import type { RateLimitRule } from '@pilo/rate-limit';
import { VERIFICATION_CODE_RESEND_SECONDS } from '../domain/identity.constants.js';

export const AUTHENTICATOR = Symbol('AUTHENTICATOR');
export const ACCOUNT_REPOSITORY = Symbol('ACCOUNT_REPOSITORY');
export const ACCOUNT_AVATAR_STORE = Symbol('ACCOUNT_AVATAR_STORE');

// The admin's accounts list (#216).
export const ACCOUNT_LIST_LIMITS = { default: 50, max: 100 } as const;
export const ACCOUNT_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;
export const ATTEMPT_COUNTER_REPOSITORY = Symbol('ATTEMPT_COUNTER_REPOSITORY');
export const IDENTITY_SETTINGS_REPOSITORY = Symbol('IDENTITY_SETTINGS_REPOSITORY');
export const OAUTH_PROVIDER_REPOSITORY = Symbol('OAUTH_PROVIDER_REPOSITORY');
export const OAUTH_DESTINATIONS = Symbol('OAUTH_DESTINATIONS');
export const TWO_FACTOR_REPOSITORY = Symbol('TWO_FACTOR_REPOSITORY');
export const TWO_FACTOR_CHALLENGE_REPOSITORY = Symbol('TWO_FACTOR_CHALLENGE_REPOSITORY');
export const TWO_FACTOR_CODES = Symbol('TWO_FACTOR_CODES');
// What the application calls itself, provided by apps/api (#432).
export const APPLICATION_NAMING = Symbol('APPLICATION_NAMING');
// Provided by apps/api, which connects it to the notifications domain.
export const IDENTITY_EMAIL_NOTIFIER = Symbol('IDENTITY_EMAIL_NOTIFIER');
// Whether an address was invited ahead of sign-up, provided by apps/api (#221).
export const SIGN_UP_INVITATIONS = Symbol('SIGN_UP_INVITATIONS');
// What other domains hold about an account, provided by apps/api (#216).
export const ACCOUNT_REFERENCES = Symbol('ACCOUNT_REFERENCES');

const FIFTEEN_MINUTES_IN_SECONDS = 900;
const ONE_HOUR_IN_SECONDS = 3600;

// Per visitor IP, on top of the per-account attempt limits. Initial values.
export const IDENTITY_RATE_LIMITS = {
  emailCheckPerIp: {
    name: 'identity.email-check.ip',
    limit: 60,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  signUpPerIp: { name: 'identity.sign-up.ip', limit: 10, windowSeconds: ONE_HOUR_IN_SECONDS },
  verifyCodePerIp: {
    name: 'identity.verify-code.ip',
    limit: 30,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  signInPerIp: {
    name: 'identity.sign-in.ip',
    limit: 50,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  // Current password checks of signed-in people (#404), like sign-in.
  currentPasswordPerIp: {
    name: 'identity.current-password.ip',
    limit: 50,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  oauthCallbackPerIp: {
    name: 'identity.oauth-callback.ip',
    limit: 30,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  passwordResetPerIp: {
    name: 'identity.password-reset.ip',
    limit: 10,
    windowSeconds: ONE_HOUR_IN_SECONDS,
  },
  resetTokenPerIp: {
    name: 'identity.reset-token.ip',
    limit: 30,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  // One password reset email per minute and per address (`retryAfter` otherwise).
  passwordResetPerEmail: {
    name: 'identity.password-reset.email',
    limit: 1,
    windowSeconds: VERIFICATION_CODE_RESEND_SECONDS,
  },
  // One verification code per minute and per address (`retryAfter` otherwise).
  codePerEmail: {
    name: 'identity.code.email',
    limit: 1,
    windowSeconds: VERIFICATION_CODE_RESEND_SECONDS,
  },
  // Asking for another code, or for a provider's sign-in page, is counted per visitor like the
  // steps around it (#395): the per-address and per-account limits above stay.
  codeResendPerIp: {
    name: 'identity.code-resend.ip',
    limit: 30,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  oauthStartPerIp: {
    name: 'identity.oauth-start.ip',
    limit: 30,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  // The code of an email change (#404): verified like the sign-up code, and one code per minute
  // and per account (`retryAfter` otherwise).
  emailChangeVerifyPerIp: {
    name: 'identity.email-change-verify.ip',
    limit: 30,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  // Two-factor codes and recovery codes (#432): the second step of a sign-in, turning two-factor
  // on and off. On top of the per-account lock and of the five tries of a pending token.
  twoFactorCodePerIp: {
    name: 'identity.two-factor-code.ip',
    limit: 30,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  emailChangeCodePerAccount: {
    name: 'identity.email-change-code.account',
    limit: 1,
    windowSeconds: VERIFICATION_CODE_RESEND_SECONDS,
  },
} satisfies Record<string, RateLimitRule>;
export const BETTER_AUTH = Symbol('BETTER_AUTH');
export const IDENTITY_OPTIONS = Symbol('IDENTITY_OPTIONS');
