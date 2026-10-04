import type { ACCESS_LEVELS, SIGN_IN_METHODS } from './identity.constants.js';

export type AccessLevel = (typeof ACCESS_LEVELS)[number];
export type SignInMethod = (typeof SIGN_IN_METHODS)[number];

export interface AccountState {
  id: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  avatarUrl: string | null;
  locale: string;
  access: AccessLevel;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProfileChanges {
  firstName?: string;
  avatarUrl?: string | null;
  locale?: string;
}

export interface AttemptPolicy {
  scope: string;
  maxFailures: number;
  lockSeconds: number;
}

export interface AttemptCounterState {
  scope: string;
  subject: string;
  failures: number;
  lockedUntil: Date | null;
}

// Outcome of a failed attempt: either attempts are left, or the subject is now locked.
export type FailureOutcome =
  | { locked: false; remainingAttempts: number }
  | { locked: true; retryAfterSeconds: number };

export interface IdentitySettingsState {
  signUpAccess: AccessLevel;
  // Where password reset links point to (the customer's front); null disables password reset.
  passwordResetUrlTemplate: string | null;
  updatedAt: Date | null;
}

export interface IdentitySettingsChanges {
  signUpAccess: AccessLevel;
  passwordResetUrlTemplate?: string | null;
}

export interface IdentityModuleOptions {
  // Signs authentication data (AUTH_SECRET), injected at deployment.
  authSecret: string;
}
