import { ImageFormatUnsupportedError, ImageTooLargeError } from '@pilo/images';
import { HttpError } from '@pilo/http';
import type {
  AccountListItem,
  AccountPage,
  CodeSentResult,
  ConfigureOAuthProviderInput,
  CurrentSessionState,
  PasswordResetInspection,
  SecondStepSignedIn,
  MySessionView,
  SessionInfo,
  SignedIn,
} from '../../application/identity.types.js';
import type { Account } from '../../domain/account.js';
import type { IdentitySettings } from '../../domain/identity-settings.js';
import type {
  EarlyAccessStatus,
  OAuthProviderType,
  SecondFactorProof,
  SignInMethods,
} from '../../domain/identity.types.js';
import type { OAuthProviderSettings } from '../../domain/oauth-provider-settings.js';
import {
  AccountAlreadyExistsError,
  AccountDeletionBlockedError,
  AccountAvatarNotFoundError,
  SessionNotFoundError,
  AccountNotFoundError,
  AccountSuspendedError,
  AttemptsLockedError,
  CodeExpiredError,
  CurrentPasswordRequiredError,
  EmailAlreadyUsedError,
  EmailChangeNotPendingError,
  EmailNotVerifiedError,
  IdentityInvalidError,
  InvalidCodeError,
  InvalidCredentialsError,
  InvalidCurrentPasswordError,
  LastSignInMethodError,
  OAuthDeniedError,
  OAuthEmailAlreadyUsedError,
  OAuthEmailMissingError,
  OAuthFailedError,
  OAuthProviderNotConfiguredError,
  OAuthProviderUrlRefusedError,
  OAuthStateInvalidError,
  PasswordNotSetError,
  ReauthenticationRequiredError,
  PasswordResetNotConfiguredError,
  ProviderIdentityInUseError,
  ResetTokenInvalidError,
  SessionInvalidError,
  SignInMethodAlreadyLinkedError,
  SignInMethodNotLinkedError,
  TwoFactorAlreadyEnabledError,
  TwoFactorNotEnabledError,
  TwoFactorRequiredError,
  TwoFactorSetupNotStartedError,
  TwoFactorTokenInvalidError,
} from '../../domain/errors.js';
import { IDENTITY_ERROR_CODES, MFA_AMR } from './identity.constants.js';
import type {
  AccountResponse,
  ConfigureOAuthProviderBody,
  CodeSentResponse,
  CurrentSessionResponse,
  IdentitySettingsResponse,
  OAuthProviderResponse,
  PasswordResetInspectionResponse,
  SecondStepSignedInResponse,
  SignedInResponse,
  SignInMethodsResponse,
  AdminAccountListResponse,
  AdminAccountResponse,
} from './identity.types.js';

export function toAccountResponse(account: Account): AccountResponse {
  const {
    updatedAt: _updatedAt,
    emailVerifiedAt: _emailVerifiedAt,
    lastSignedInAt: _lastSignedInAt,
    suspendedAt: _suspendedAt,
    createdAt,
    ...state
  } = account.toState();
  return { ...state, createdAt: createdAt.toISOString() };
}

// An account for the admin (#216): its activity, suspension and sign-in methods.
export function toAdminAccountResponse({
  account,
  signInMethods,
}: AccountListItem): AdminAccountResponse {
  const { emailVerifiedAt, lastSignedInAt, suspendedAt } = account.toState();
  return Object.assign(toAccountResponse(account), {
    emailVerifiedAt: emailVerifiedAt?.toISOString() ?? null,
    lastSignedInAt: lastSignedInAt?.toISOString() ?? null,
    suspendedAt: suspendedAt?.toISOString() ?? null,
    signInMethods,
  });
}

// The admin's accounts list (#216).
export function toAdminAccountListResponse(page: AccountPage): AdminAccountListResponse {
  return {
    items: page.items.map(({ account, signInMethods }) => {
      return toAdminAccountResponse({ account, signInMethods });
    }),
    pageInfo: { nextCursor: page.next },
  };
}

// A sign-in, with where its account stands in early access (#507).
export function toSignedInResponse(
  { session, account }: SignedIn,
  earlyAccess: EarlyAccessStatus | null,
): SignedInResponse {
  return {
    session: { token: session.token, expiresAt: session.expiresAt.toISOString() },
    account: Object.assign(toAccountResponse(account), { earlyAccess }),
  };
}

export function toSecondStepSignedInResponse(
  signedIn: SecondStepSignedIn,
  earlyAccess: EarlyAccessStatus | null,
): SecondStepSignedInResponse {
  return Object.assign(toSignedInResponse(signedIn, earlyAccess), {
    recoveryCodesRemaining: signedIn.recoveryCodesRemaining,
  });
}

// The second factor a body carries: the schema lets exactly one of the two through.
export function toSecondFactorProof(body: {
  code?: string | undefined;
  recoveryCode?: string | undefined;
}): SecondFactorProof {
  return body.code === undefined ? { recoveryCode: body.recoveryCode ?? '' } : { code: body.code };
}

// A session and how it was opened (ADR-028 § 3).
function toSessionResponse(session: SessionInfo, recent: boolean) {
  const { authenticatedAt, methods, twoFactorAt } = session.assurance;
  const mfa = twoFactorAt !== null;
  return {
    id: session.sessionId,
    expiresAt: session.expiresAt.toISOString(),
    authenticatedAt: authenticatedAt.toISOString(),
    recent,
    methods,
    twoFactorAt: twoFactorAt?.toISOString() ?? null,
    mfa,
    amr: mfa ? [...methods, MFA_AMR] : [...methods],
  };
}

export function toCurrentSessionResponse(
  { session, account, recent }: CurrentSessionState,
  earlyAccess: EarlyAccessStatus | null,
): CurrentSessionResponse {
  return {
    session: toSessionResponse(session, recent),
    account: Object.assign(toAccountResponse(account), { earlyAccess }),
  };
}

export function toSignInMethodsResponse(methods: SignInMethods): SignInMethodsResponse {
  return {
    password: methods.password,
    providers: methods.providers.map(({ provider, email, linkedAt }) => ({
      provider,
      email,
      linkedAt: linkedAt.toISOString(),
    })),
  };
}

export function toCodeSentResponse(result: CodeSentResult): CodeSentResponse {
  return { email: result.email, retryAfter: result.retryAfterSeconds };
}

export function toIdentitySettingsResponse(settings: IdentitySettings): IdentitySettingsResponse {
  const { signUpAccess, passwordResetUrlTemplate, sessions, updatedAt } = settings.toState();
  return {
    signUpAccess,
    passwordResetUrlTemplate,
    sessions,
    updatedAt: updatedAt?.toISOString() ?? null,
  };
}

export function toPasswordResetInspectionResponse(
  inspection: PasswordResetInspection,
): PasswordResetInspectionResponse {
  return { email: inspection.email, expiresAt: inspection.expiresAt.toISOString() };
}

// Never exposes the (encrypted) secrets.
export function toOAuthProviderResponse(settings: OAuthProviderSettings): OAuthProviderResponse {
  const { encryptedClientSecret, encryptedPrivateKey, updatedAt, ...state } = settings.toState();
  return {
    ...state,
    clientSecretSet: encryptedClientSecret !== null,
    privateKeySet: encryptedPrivateKey !== null,
    updatedAt: updatedAt.toISOString(),
  };
}

export function toIdentityHttpError(error: unknown): unknown {
  if (error instanceof OAuthProviderNotConfiguredError) {
    return new HttpError(422, IDENTITY_ERROR_CODES.oauthProviderNotConfigured, error.message);
  }
  if (error instanceof OAuthProviderUrlRefusedError) {
    return new HttpError(422, IDENTITY_ERROR_CODES.oauthProviderUrlRefused, error.message, {
      details: { fields: [{ path: error.field, message: error.message }] },
    });
  }
  if (error instanceof OAuthDeniedError) {
    return new HttpError(403, IDENTITY_ERROR_CODES.oauthDenied, error.message);
  }
  if (error instanceof OAuthStateInvalidError) {
    return new HttpError(400, IDENTITY_ERROR_CODES.oauthStateInvalid, error.message);
  }
  if (error instanceof OAuthEmailAlreadyUsedError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.emailAlreadyUsed, error.message);
  }
  if (error instanceof EmailAlreadyUsedError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.emailAlreadyUsed, error.message);
  }
  if (error instanceof EmailChangeNotPendingError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.emailChangeNotPending, error.message);
  }
  if (error instanceof OAuthEmailMissingError) {
    return new HttpError(422, IDENTITY_ERROR_CODES.oauthEmailRequired, error.message);
  }
  if (error instanceof OAuthFailedError) {
    return new HttpError(502, IDENTITY_ERROR_CODES.oauthFailed, error.message, {
      details: { reason: error.reason },
    });
  }
  // The pending token leaves in the answer's details and nowhere else: the error filter writes
  // no log for a refusal, and the message never holds it.
  if (error instanceof TwoFactorRequiredError) {
    return new HttpError(403, IDENTITY_ERROR_CODES.twoFactorRequired, error.message, {
      details: { pendingToken: error.pendingToken, expiresAt: error.expiresAt.toISOString() },
    });
  }
  if (error instanceof TwoFactorTokenInvalidError) {
    return new HttpError(400, IDENTITY_ERROR_CODES.twoFactorTokenInvalid, error.message);
  }
  if (error instanceof TwoFactorAlreadyEnabledError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.twoFactorAlreadyEnabled, error.message);
  }
  if (error instanceof TwoFactorNotEnabledError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.twoFactorNotEnabled, error.message);
  }
  if (error instanceof TwoFactorSetupNotStartedError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.twoFactorSetupNotStarted, error.message);
  }
  if (error instanceof InvalidCredentialsError) {
    return new HttpError(401, IDENTITY_ERROR_CODES.invalidCredentials, error.message, {
      details: { remainingAttempts: error.remainingAttempts },
    });
  }
  if (error instanceof InvalidCurrentPasswordError) {
    return new HttpError(403, IDENTITY_ERROR_CODES.invalidCurrentPassword, error.message, {
      details: { remainingAttempts: error.remainingAttempts },
    });
  }
  if (error instanceof CurrentPasswordRequiredError) {
    return new HttpError(400, IDENTITY_ERROR_CODES.currentPasswordRequired, error.message);
  }
  if (error instanceof SignInMethodAlreadyLinkedError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.signInMethodAlreadyLinked, error.message);
  }
  if (error instanceof ProviderIdentityInUseError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.providerIdentityInUse, error.message);
  }
  if (error instanceof SignInMethodNotLinkedError) {
    return new HttpError(404, IDENTITY_ERROR_CODES.signInMethodNotLinked, error.message);
  }
  if (error instanceof LastSignInMethodError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.lastSignInMethod, error.message);
  }
  if (error instanceof ReauthenticationRequiredError) {
    return new HttpError(403, IDENTITY_ERROR_CODES.reauthenticationRequired, error.message, {
      details: { maxAgeSeconds: error.maxAgeSeconds },
    });
  }
  if (error instanceof PasswordNotSetError) {
    return new HttpError(409, IDENTITY_ERROR_CODES.passwordNotSet, error.message);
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
  if (error instanceof ImageFormatUnsupportedError) {
    return new HttpError(422, IDENTITY_ERROR_CODES.imageFormatUnsupported, error.message);
  }
  if (error instanceof ImageTooLargeError) {
    return new HttpError(413, IDENTITY_ERROR_CODES.payloadTooLarge, error.message);
  }
  if (error instanceof SessionNotFoundError) {
    return new HttpError(404, IDENTITY_ERROR_CODES.sessionNotFound, error.message);
  }
  if (error instanceof AccountAvatarNotFoundError) {
    return new HttpError(404, IDENTITY_ERROR_CODES.avatarNotFound, error.message);
  }
  if (error instanceof AccountNotFoundError) {
    return new HttpError(404, IDENTITY_ERROR_CODES.accountNotFound, error.message);
  }
  if (error instanceof AccountDeletionBlockedError) {
    return new HttpError(
      409,
      error.blocker === 'OWNS_ORGANIZATIONS'
        ? IDENTITY_ERROR_CODES.accountOwnsOrganizations
        : IDENTITY_ERROR_CODES.accountHasActiveSubscriptions,
      error.message,
      { details: { organizations: error.organizations } },
    );
  }
  if (error instanceof AccountSuspendedError) {
    return new HttpError(403, IDENTITY_ERROR_CODES.accountSuspended, error.message);
  }
  if (error instanceof IdentityInvalidError) {
    return new HttpError(400, IDENTITY_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}

// Admin body → use case input: the type-specific fields become options.
export function toConfigureOAuthProviderInput(
  provider: string,
  body: ConfigureOAuthProviderBody,
): ConfigureOAuthProviderInput {
  const { displayName, clientId, redirectUri, enabled } = body;
  const common = { provider, displayName, clientId, redirectUri, enabled };
  switch (body.type) {
    case 'apple':
      return {
        ...common,
        type: 'apple',
        privateKey: body.privateKey,
        options: { teamId: body.teamId, keyId: body.keyId },
      };
    case 'microsoft':
      return {
        ...common,
        type: 'microsoft',
        clientSecret: body.clientSecret,
        options: { tenantId: body.tenantId },
      };
    case 'gitlab':
      return {
        ...common,
        type: 'gitlab',
        clientSecret: body.clientSecret,
        options: { issuer: body.issuer },
      };
    case 'oidc':
      return {
        ...common,
        type: 'oidc',
        clientSecret: body.clientSecret,
        options: { discoveryUrl: body.discoveryUrl, scopes: body.scopes },
      };
    default:
      return {
        ...common,
        type: body.type satisfies OAuthProviderType,
        clientSecret: body.clientSecret,
        options: {},
      };
  }
}

export function toMySessionsResponse(sessions: MySessionView[]) {
  return {
    sessions: sessions.map((session) => ({
      id: session.id,
      current: session.current,
      createdAt: session.createdAt.toISOString(),
      lastActiveAt: session.lastActiveAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      mfa: session.mfa,
      approximateAddress: session.approximateAddress,
      device: session.device,
    })),
  };
}
