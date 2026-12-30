import type { AccountDeletionBlocker, BlockingOrganization } from './identity.types.js';

export class IdentityInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdentityInvalidError';
  }
}

export class AccountAlreadyExistsError extends Error {
  constructor() {
    super('An account already exists for this email');
    this.name = 'AccountAlreadyExistsError';
  }
}

// The account is suspended by an admin: no sign-in until it is reinstated.
export class AccountSuspendedError extends Error {
  constructor() {
    super('Account suspended');
    this.name = 'AccountSuspendedError';
  }
}

// The account cannot be deleted yet (#216, #404): see the blocker and the organizations that block.
export class AccountDeletionBlockedError extends Error {
  constructor(
    readonly blocker: AccountDeletionBlocker,
    readonly organizations: BlockingOrganization[] = [],
  ) {
    super(
      blocker === 'OWNS_ORGANIZATIONS'
        ? 'The account owns a team organization'
        : 'An organization of the account has a running paid subscription',
    );
    this.name = 'AccountDeletionBlockedError';
  }
}

export class AccountNotFoundError extends Error {
  constructor() {
    super('Account not found');
    this.name = 'AccountNotFoundError';
  }
}

export class InvalidCredentialsError extends Error {
  constructor(readonly remainingAttempts: number) {
    super('Invalid email or password');
    this.name = 'InvalidCredentialsError';
  }
}

// A signed-in person gave a wrong current password (#404): says nothing more than « wrong ».
export class InvalidCurrentPasswordError extends Error {
  constructor(readonly remainingAttempts: number) {
    super('The current password is not right');
    this.name = 'InvalidCurrentPasswordError';
  }
}

// The account signs in with a provider only: it has no password to give or to change (#404).
export class PasswordNotSetError extends Error {
  constructor() {
    super('This account has no password: set one with a password reset first');
    this.name = 'PasswordNotSetError';
  }
}

// The account has no password, and its session was not opened recently enough to stand in for one
// (#32): the person signs in again, then retries within `maxAgeSeconds`.
export class ReauthenticationRequiredError extends Error {
  constructor(readonly maxAgeSeconds: number) {
    super('Sign in again: this change needs a sign-in of the last few minutes');
    this.name = 'ReauthenticationRequiredError';
  }
}

// The account has a password and the change needs it: none was given (#424).
export class CurrentPasswordRequiredError extends Error {
  constructor() {
    super('This account has a password: give the current password');
    this.name = 'CurrentPasswordRequiredError';
  }
}

// The account already signs in with this provider (#424).
export class SignInMethodAlreadyLinkedError extends Error {
  constructor(readonly provider: string) {
    super(`This account already signs in with ${provider}`);
    this.name = 'SignInMethodAlreadyLinkedError';
  }
}

// The identity the provider answered with signs another account in (#424). Says nothing of it.
export class ProviderIdentityInUseError extends Error {
  constructor() {
    super('This provider identity already signs another account in');
    this.name = 'ProviderIdentityInUseError';
  }
}

// The account does not sign in with this provider (#424).
export class SignInMethodNotLinkedError extends Error {
  constructor(readonly provider: string) {
    super(`This account does not sign in with ${provider}`);
    this.name = 'SignInMethodNotLinkedError';
  }
}

// Removing it would leave the account with no way to sign in (#424).
export class LastSignInMethodError extends Error {
  constructor() {
    super(
      'This is the only way to sign in to this account: set a password or link another provider first',
    );
    this.name = 'LastSignInMethodError';
  }
}

// The address an account asks for belongs to another account (#404).
export class EmailAlreadyUsedError extends Error {
  constructor() {
    super('This address is already used by another account');
    this.name = 'EmailAlreadyUsedError';
  }
}

// No email change is waiting for its code on this account (#404).
export class EmailChangeNotPendingError extends Error {
  constructor() {
    super('No email change is pending for this account');
    this.name = 'EmailChangeNotPendingError';
  }
}

export class EmailNotVerifiedError extends Error {
  constructor() {
    super('The email address is not verified yet');
    this.name = 'EmailNotVerifiedError';
  }
}

export class InvalidCodeError extends Error {
  constructor(readonly remainingAttempts: number) {
    super('Invalid verification code');
    this.name = 'InvalidCodeError';
  }
}

export class CodeExpiredError extends Error {
  constructor() {
    super('The verification code has expired, ask for a new one');
    this.name = 'CodeExpiredError';
  }
}

// Too many failures: the subject is locked for `retryAfterSeconds`.
export class AttemptsLockedError extends Error {
  constructor(
    readonly scope: string,
    readonly retryAfterSeconds: number,
  ) {
    super('Too many failed attempts, retry later');
    this.name = 'AttemptsLockedError';
  }
}

// The first step of a sign-in was passed and the account has two-factor authentication on (#432):
// no session is opened. The pending token is given to the caller once and never written anywhere:
// not in this error's message, not in a log.
export class TwoFactorRequiredError extends Error {
  constructor(
    readonly pendingToken: string,
    readonly expiresAt: Date,
  ) {
    super('Two-factor authentication is required: complete the sign-in with a code');
    this.name = 'TwoFactorRequiredError';
  }
}

// The pending token of a second step is unknown, expired, already used, or spent by too many
// wrong codes (#432). Says nothing more.
export class TwoFactorTokenInvalidError extends Error {
  constructor() {
    super('This sign-in attempt is unknown, expired or already used: sign in again');
    this.name = 'TwoFactorTokenInvalidError';
  }
}

export class TwoFactorAlreadyEnabledError extends Error {
  constructor() {
    super('Two-factor authentication is already on for this account');
    this.name = 'TwoFactorAlreadyEnabledError';
  }
}

export class TwoFactorNotEnabledError extends Error {
  constructor() {
    super('Two-factor authentication is not on for this account');
    this.name = 'TwoFactorNotEnabledError';
  }
}

// Turning two-factor on needs a setup started before (#432).
export class TwoFactorSetupNotStartedError extends Error {
  constructor() {
    super('No two-factor setup is pending for this account: start one first');
    this.name = 'TwoFactorSetupNotStartedError';
  }
}

export class PasswordResetNotConfiguredError extends Error {
  constructor() {
    super('Password reset is not configured for this instance');
    this.name = 'PasswordResetNotConfiguredError';
  }
}

export class ResetTokenInvalidError extends Error {
  constructor() {
    super('This password reset link is invalid or has expired');
    this.name = 'ResetTokenInvalidError';
  }
}

export class OAuthProviderNotConfiguredError extends Error {
  constructor(readonly provider: string) {
    super(`Sign-in with ${provider} is not configured for this instance`);
    this.name = 'OAuthProviderNotConfiguredError';
  }
}

export class OAuthDeniedError extends Error {
  constructor() {
    super('The sign-in was cancelled or denied at the provider');
    this.name = 'OAuthDeniedError';
  }
}

export class OAuthStateInvalidError extends Error {
  constructor() {
    super('The sign-in attempt is unknown, already used or expired: start again');
    this.name = 'OAuthStateInvalidError';
  }
}

export class OAuthEmailAlreadyUsedError extends Error {
  constructor() {
    super('This address is already used by an account that signs in with its email');
    this.name = 'OAuthEmailAlreadyUsedError';
  }
}

export class OAuthEmailMissingError extends Error {
  constructor() {
    super('The provider did not share a verified email address');
    this.name = 'OAuthEmailMissingError';
  }
}

export class OAuthFailedError extends Error {
  // `reason` is the provider-neutral code reported by the authentication provider.
  constructor(readonly reason: string) {
    super(`The sign-in with the provider failed (${reason})`);
    this.name = 'OAuthFailedError';
  }
}

export class SessionInvalidError extends Error {
  constructor() {
    super('The session is invalid or has expired');
    this.name = 'SessionInvalidError';
  }
}

// A provider URL the instance may not call (docs/SECURITY.md → Outbound connections). `field`
// names the refused option; the message never carries an address the host resolved to.
export class OAuthProviderUrlRefusedError extends Error {
  constructor(readonly field: 'discoveryUrl' | 'issuer') {
    super(
      'The provider URL is refused: credentials in the URL, or a private, loopback, link-local or reserved address',
    );
    this.name = 'OAuthProviderUrlRefusedError';
  }
}

export class AccountAvatarNotFoundError extends Error {
  constructor() {
    super('Avatar not found');
    this.name = 'AccountAvatarNotFoundError';
  }
}

// Not a session of the account (ADR-028 § 4): unknown, ended, or another person's.
export class SessionNotFoundError extends Error {
  constructor() {
    super('Session not found');
    this.name = 'SessionNotFoundError';
  }
}
