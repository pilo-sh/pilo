import type {
  Authenticator,
  CodeVerificationResult,
  EmailChangeResult,
  IssuedSession,
  OAuthCallback,
  OAuthResult,
  OAuthStart,
  PasswordReset,
  PasswordSignInResult,
  SessionInfo,
} from '../application/identity.types.js';
import type { AccessLevel, OAuthProviderId } from '../domain/identity.types.js';
import type { BetterAuthRegistry } from './better-auth-registry.js';
import {
  BETTER_AUTH_ERRORS,
  EMAIL_CHANGE_IDENTIFIER_PREFIX,
  EMAIL_IN_USE_MESSAGE,
  OAUTH_CALLBACK_ERRORS,
  OAUTH_ERROR_PARAMETER,
  OAUTH_ERROR_URL,
  OAUTH_STATE_PARAMETER,
  OAUTH_SUCCESS_URL,
  PASSWORD_RESET_IDENTIFIER_PREFIX,
  SESSION_ACCOUNT_FIELD,
  SESSION_ID_FIELD,
  SESSION_MODEL,
  UNIQUE_VIOLATION_CODE,
  UNKNOWN_OAUTH_FAILURE,
} from './identity.constants.js';
import type { BetterAuthInstance } from './identity.types.js';

function errorCode(error: unknown): string | undefined {
  const code = (error as { body?: { code?: unknown } } | null)?.body?.code;
  return typeof code === 'string' ? code : undefined;
}

// Another account holds the address: refused by Better Auth, or by the unique constraint when
// two changes to the same address ran at once.
function addressTaken(error: unknown): boolean {
  const failure = error as {
    body?: { message?: unknown };
    code?: unknown;
    cause?: { code?: unknown };
  } | null;
  return (
    failure?.body?.message === EMAIL_IN_USE_MESSAGE ||
    failure?.code === UNIQUE_VIOLATION_CODE ||
    failure?.cause?.code === UNIQUE_VIOLATION_CODE
  );
}

function bearer(token: string): Headers {
  return new Headers({ authorization: `Bearer ${token}` });
}

function oauthFailure(code: string | null): OAuthResult {
  if (code === OAUTH_CALLBACK_ERRORS.denied) {
    return { status: 'denied' };
  }
  if (code === OAUTH_CALLBACK_ERRORS.emailAlreadyUsed) {
    return { status: 'email-already-used' };
  }
  if (code && (OAUTH_CALLBACK_ERRORS.emailMissing as readonly string[]).includes(code)) {
    return { status: 'email-missing' };
  }
  if (code && (OAUTH_CALLBACK_ERRORS.stateInvalid as readonly string[]).includes(code)) {
    return { status: 'state-invalid' };
  }
  return { status: 'failed', reason: code ?? UNKNOWN_OAUTH_FAILURE };
}

// Translates Better Auth's server API into the Authenticator port: its models and error
// codes never leave this adapter (ADR-003).
export class BetterAuthAuthenticator implements Authenticator {
  constructor(private readonly registry: BetterAuthRegistry) {}

  async createUnverifiedAccount(input: {
    email: string;
    password: string;
    firstName: string;
    locale: string;
    access: AccessLevel;
  }): Promise<void> {
    const auth = await this.registry.current();
    await auth.api.signUpEmail({
      body: {
        email: input.email,
        password: input.password,
        name: input.firstName,
        locale: input.locale,
        access: input.access,
      },
    });
  }

  async sendVerificationCode(email: string): Promise<void> {
    const auth = await this.registry.current();
    await auth.api.sendVerificationOTP({ body: { email, type: 'email-verification' } });
  }

  async verifyEmailCode(email: string, code: string): Promise<CodeVerificationResult> {
    const auth = await this.registry.current();
    try {
      const result = await auth.api.verifyEmailOTP({ body: { email, otp: code } });
      if (!result.token) {
        return { status: 'invalid' };
      }
      return { status: 'verified', session: await this.issued(auth, result.token) };
    } catch (error) {
      switch (errorCode(error)) {
        case BETTER_AUTH_ERRORS.expiredCode:
        // The code was invalidated after too many attempts: a new one is needed.
        case BETTER_AUTH_ERRORS.tooManyCodeAttempts:
          return { status: 'expired' };
        case BETTER_AUTH_ERRORS.invalidCode:
        case BETTER_AUTH_ERRORS.userNotFound:
          return { status: 'invalid' };
        default:
          throw error;
      }
    }
  }

  async signInWithPassword(email: string, password: string): Promise<PasswordSignInResult> {
    const auth = await this.registry.current();
    try {
      const result = await auth.api.signInEmail({ body: { email, password } });
      return { status: 'signed-in', session: await this.issued(auth, result.token) };
    } catch (error) {
      switch (errorCode(error)) {
        case BETTER_AUTH_ERRORS.invalidCredentials:
          return { status: 'invalid' };
        case BETTER_AUTH_ERRORS.emailNotVerified:
          return { status: 'unverified' };
        default:
          throw error;
      }
    }
  }

  async signOut(token: string): Promise<void> {
    const auth = await this.registry.current();
    await auth.api.signOut({ headers: bearer(token) });
  }

  async revokeSessions(accountId: string): Promise<void> {
    const context = await (await this.registry.current()).$context;
    await context.internalAdapter.deleteUserSessions(accountId);
  }

  // Deleted through the adapter by account and session id, never by a stored token (hashed at
  // rest, ADR-013 § 9: Better Auth's own « revoke other sessions » compares tokens).
  async revokeOtherSessions(accountId: string, keptSessionId: string): Promise<void> {
    const context = await (await this.registry.current()).$context;
    await context.adapter.deleteMany({
      model: SESSION_MODEL,
      where: [
        { field: SESSION_ACCOUNT_FIELD, value: accountId },
        { field: SESSION_ID_FIELD, operator: 'ne', value: keptSessionId },
      ],
    });
  }

  async checkPassword(sessionToken: string, password: string): Promise<boolean> {
    const auth = await this.registry.current();
    try {
      await auth.api.verifyPassword({ body: { password }, headers: bearer(sessionToken) });
      return true;
    } catch (error) {
      if (errorCode(error) === BETTER_AUTH_ERRORS.invalidPassword) {
        return false;
      }
      throw error;
    }
  }

  // Better Auth verifies the current password and hashes the new one. Its own revocation of the
  // other sessions replaces the caller's session by a new one: Pilo keeps it (revokeOtherSessions).
  async changePassword(
    sessionToken: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<'changed' | 'invalid'> {
    const auth = await this.registry.current();
    try {
      await auth.api.changePassword({
        body: { currentPassword, newPassword, revokeOtherSessions: false },
        headers: bearer(sessionToken),
      });
      return 'changed';
    } catch (error) {
      const code = errorCode(error);
      if (
        code === BETTER_AUTH_ERRORS.invalidPassword ||
        code === BETTER_AUTH_ERRORS.credentialAccountNotFound
      ) {
        return 'invalid';
      }
      throw error;
    }
  }

  async findSession(token: string): Promise<SessionInfo | null> {
    return this.session(await this.registry.current(), token);
  }

  async startEmailChange(sessionToken: string, newEmail: string): Promise<void> {
    const auth = await this.registry.current();
    await auth.api.requestEmailChangeEmailOTP({
      body: { newEmail },
      headers: bearer(sessionToken),
    });
  }

  async verifyEmailChange(
    sessionToken: string,
    newEmail: string,
    code: string,
  ): Promise<EmailChangeResult> {
    const auth = await this.registry.current();
    try {
      await auth.api.changeEmailEmailOTP({
        body: { newEmail, otp: code },
        headers: bearer(sessionToken),
      });
      return 'changed';
    } catch (error) {
      switch (errorCode(error)) {
        case BETTER_AUTH_ERRORS.expiredCode:
        // The code was invalidated after too many attempts: a new one is needed.
        case BETTER_AUTH_ERRORS.tooManyCodeAttempts:
          return 'expired';
        case BETTER_AUTH_ERRORS.invalidCode:
          return 'invalid';
        default:
          if (addressTaken(error)) {
            return 'taken';
          }
          throw error;
      }
    }
  }

  async cancelEmailChange(email: string, newEmail: string): Promise<void> {
    const context = await (await this.registry.current()).$context;
    await context.internalAdapter.deleteVerificationByIdentifier(
      `${EMAIL_CHANGE_IDENTIFIER_PREFIX}${email}-${newEmail}`,
    );
  }

  async requestPasswordReset(email: string): Promise<void> {
    const auth = await this.registry.current();
    await auth.api.requestPasswordReset({ body: { email } });
  }

  // Read through Better Auth's internal adapter, which applies the hashed identifier storage.
  async findPasswordReset(token: string): Promise<PasswordReset | null> {
    const context = await (await this.registry.current()).$context;
    const verification = await context.internalAdapter.findVerificationValue(
      `${PASSWORD_RESET_IDENTIFIER_PREFIX}${token}`,
    );
    return verification
      ? { accountId: verification.value, expiresAt: new Date(verification.expiresAt) }
      : null;
  }

  async resetPassword(token: string, newPassword: string): Promise<'reset' | 'invalid'> {
    const auth = await this.registry.current();
    try {
      await auth.api.resetPassword({ body: { token, newPassword } });
      return 'reset';
    } catch (error) {
      if (errorCode(error) === BETTER_AUTH_ERRORS.invalidToken) {
        return 'invalid';
      }
      throw error;
    }
  }

  async startOAuth(provider: OAuthProviderId, locale: string): Promise<OAuthStart> {
    const auth = await this.registry.refreshed();
    const result = await this.registry.calling(() =>
      auth.api.signInSocial({
        body: {
          provider,
          disableRedirect: true,
          callbackURL: OAUTH_SUCCESS_URL,
          errorCallbackURL: OAUTH_ERROR_URL,
          newUserCallbackURL: OAUTH_SUCCESS_URL,
          additionalData: { locale },
        },
      }),
    );
    if (!result.url) {
      throw new Error(`No authorization URL for ${provider}`);
    }
    const state = new URL(result.url).searchParams.get(OAUTH_STATE_PARAMETER);
    if (!state) {
      throw new Error(`No OAuth state in the authorization URL of ${provider}`);
    }
    return { url: result.url, state };
  }

  // Better Auth answers the callback with a redirect: to the success URL with a session cookie,
  // or to the error URL with an error code. Both are only read here.
  async completeOAuth(provider: OAuthProviderId, callback: OAuthCallback): Promise<OAuthResult> {
    const auth = await this.registry.refreshed();
    // The token exchange, the user info and the provider's keys are fetched here.
    const response = await this.registry.calling(() =>
      auth.api.callbackOAuth({
        params: { id: provider },
        query: {
          state: callback.state,
          ...(callback.code === undefined ? {} : { code: callback.code }),
          ...(callback.error === undefined ? {} : { error: callback.error }),
          ...(callback.user === undefined ? {} : { user: callback.user }),
        },
        asResponse: true,
      }),
    );
    const location = response.headers.get('location') ?? '';
    if (!location.startsWith(OAUTH_SUCCESS_URL)) {
      return oauthFailure(
        location ? new URL(location).searchParams.get(OAUTH_ERROR_PARAMETER) : null,
      );
    }
    const token = await this.sessionTokenFrom(auth, response);
    return token
      ? { status: 'signed-in', session: await this.issued(auth, token) }
      : { status: 'failed', reason: UNKNOWN_OAUTH_FAILURE };
  }

  private async sessionTokenFrom(
    auth: BetterAuthInstance,
    response: Response,
  ): Promise<string | null> {
    const { authCookies } = await auth.$context;
    const cookie = response.headers
      .getSetCookie()
      .find((value) => value.startsWith(`${authCookies.sessionToken.name}=`));
    const value = cookie?.split(';')[0]?.slice(authCookies.sessionToken.name.length + 1);
    // The cookie holds `<token>.<signature>`: only the token is the bearer credential.
    return value ? (decodeURIComponent(value).split('.')[0] ?? null) : null;
  }

  private async session(auth: BetterAuthInstance, token: string): Promise<SessionInfo | null> {
    const result = await auth.api.getSession({ headers: bearer(token) });
    if (!result) {
      return null;
    }
    return {
      sessionId: result.session.id,
      accountId: result.session.userId,
      expiresAt: new Date(result.session.expiresAt),
    };
  }

  private async issued(auth: BetterAuthInstance, token: string): Promise<IssuedSession> {
    const session = await this.session(auth, token);
    if (!session) {
      throw new Error('The session just issued could not be read');
    }
    return { token, expiresAt: session.expiresAt, accountId: session.accountId };
  }
}
