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

export class SessionInvalidError extends Error {
  constructor() {
    super('The session is invalid or has expired');
    this.name = 'SessionInvalidError';
  }
}
