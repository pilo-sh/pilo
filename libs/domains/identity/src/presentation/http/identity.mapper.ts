import { HttpError } from '@pilo-platform/http';
import type {
  CodeSentResult,
  CurrentSession,
  PasswordResetInspection,
  SignedIn,
} from '../../application/identity.types.js';
import type { Account } from '../../domain/account.js';
import type { IdentitySettings } from '../../domain/identity-settings.js';
import {
  AccountAlreadyExistsError,
  AccountNotFoundError,
  AttemptsLockedError,
  CodeExpiredError,
  EmailNotVerifiedError,
  IdentityInvalidError,
  InvalidCodeError,
  InvalidCredentialsError,
  PasswordResetNotConfiguredError,
  ResetTokenInvalidError,
  SessionInvalidError,
} from '../../domain/errors.js';
import { IDENTITY_ERROR_CODES } from './identity.constants.js';
import type {
  AccountResponse,
  CodeSentResponse,
  CurrentSessionResponse,
  IdentitySettingsResponse,
  PasswordResetInspectionResponse,
  SignedInResponse,
} from './identity.types.js';

export function toAccountResponse(account: Account): AccountResponse {
  const { updatedAt: _updatedAt, createdAt, ...state } = account.toState();
  return { ...state, createdAt: createdAt.toISOString() };
}

export function toSignedInResponse({ session, account }: SignedIn): SignedInResponse {
  return {
    session: { token: session.token, expiresAt: session.expiresAt.toISOString() },
    account: toAccountResponse(account),
  };
}

export function toCurrentSessionResponse({
  session,
  account,
}: CurrentSession): CurrentSessionResponse {
  return {
    session: { id: session.sessionId, expiresAt: session.expiresAt.toISOString() },
    account: toAccountResponse(account),
  };
}

export function toCodeSentResponse(result: CodeSentResult): CodeSentResponse {
  return { email: result.email, retryAfter: result.retryAfterSeconds };
}

export function toIdentitySettingsResponse(settings: IdentitySettings): IdentitySettingsResponse {
  const { signUpAccess, passwordResetUrlTemplate, updatedAt } = settings.toState();
  return { signUpAccess, passwordResetUrlTemplate, updatedAt: updatedAt?.toISOString() ?? null };
}

export function toPasswordResetInspectionResponse(
  inspection: PasswordResetInspection,
): PasswordResetInspectionResponse {
  return { email: inspection.email, expiresAt: inspection.expiresAt.toISOString() };
}

export function toIdentityHttpError(error: unknown): unknown {
  if (error instanceof InvalidCredentialsError) {
    return new HttpError(401, IDENTITY_ERROR_CODES.invalidCredentials, error.message, {
      details: { remainingAttempts: error.remainingAttempts },
    });
  }
  if (error instanceof InvalidCodeError) {
    return new HttpError(400, IDENTITY_ERROR_CODES.invalidCode, error.message, {
      details: { remainingAttempts: error.remainingAttempts },
    });
  }
  if (error instanceof AttemptsLockedError) {
    return new HttpError(429, IDENTITY_ERROR_CODES.tooManyAttempts, error.message, {
      headers: { 'Retry-After': String(error.retryAfterSeconds) },
      details: { retryAfter: error.retryAfterSeconds },
    });
  }
  if (error instanceof CodeExpiredError) {
    return new HttpError(400, IDENTITY_ERROR_CODES.codeExpired, error.message);
  }
  if (error instanceof EmailNotVerifiedError) {
    return new HttpError(403, IDENTITY_ERROR_CODES.emailNotVerified, error.message);
  }
  if (error instanceof SessionInvalidError) {
    return new HttpError(401, IDENTITY_ERROR_CODES.sessionInvalid, error.message);
  }
  if (error instanceof ResetTokenInvalidError) {
    return new HttpError(400, IDENTITY_ERROR_CODES.resetTokenInvalid, error.message);
  }
  if (error instanceof PasswordResetNotConfiguredError) {
    return new HttpError(422, IDENTITY_ERROR_CODES.passwordResetNotConfigured, error.message);
  }
  if (error instanceof AccountAlreadyExistsError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.accountAlreadyExists, error.message);
  }
  if (error instanceof AccountNotFoundError) {
    return new HttpError(404, IDENTITY_ERROR_CODES.accountNotFound, error.message);
  }
  if (error instanceof IdentityInvalidError) {
    return new HttpError(400, IDENTITY_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}
