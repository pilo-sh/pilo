import type {
  Authenticator,
  CodeVerificationResult,
  IssuedSession,
  PasswordReset,
  PasswordSignInResult,
  SessionInfo,
} from '../application/identity.types.js';
import type { AccessLevel } from '../domain/identity.types.js';
import { BETTER_AUTH_ERRORS, PASSWORD_RESET_IDENTIFIER_PREFIX } from './identity.constants.js';
import type { BetterAuthInstance } from './identity.types.js';

function errorCode(error: unknown): string | undefined {
  const code = (error as { body?: { code?: unknown } } | null)?.body?.code;
  return typeof code === 'string' ? code : undefined;
}

function bearer(token: string): Headers {
  return new Headers({ authorization: `Bearer ${token}` });
}

// Translates Better Auth's server API into the Authenticator port: its models and error
// codes never leave this adapter (ADR-003).
export class BetterAuthAuthenticator implements Authenticator {
  constructor(private readonly auth: BetterAuthInstance) {}

  async createUnverifiedAccount(input: {
    email: string;
    password: string;
    firstName: string;
    locale: string;
    access: AccessLevel;
  }): Promise<void> {
    await this.auth.api.signUpEmail({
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
    await this.auth.api.sendVerificationOTP({ body: { email, type: 'email-verification' } });
  }

  async verifyEmailCode(email: string, code: string): Promise<CodeVerificationResult> {
    try {
      const result = await this.auth.api.verifyEmailOTP({ body: { email, otp: code } });
      if (!result.token) {
        return { status: 'invalid' };
      }
      return { status: 'verified', session: await this.issued(result.token) };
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
    try {
      const result = await this.auth.api.signInEmail({ body: { email, password } });
      return { status: 'signed-in', session: await this.issued(result.token) };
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
    await this.auth.api.signOut({ headers: bearer(token) });
  }

  async findSession(token: string): Promise<SessionInfo | null> {
    const result = await this.auth.api.getSession({ headers: bearer(token) });
    if (!result) {
      return null;
    }
    return {
      sessionId: result.session.id,
      accountId: result.session.userId,
      expiresAt: new Date(result.session.expiresAt),
    };
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.auth.api.requestPasswordReset({ body: { email } });
  }

  // Read through Better Auth's internal adapter, which applies the hashed identifier storage.
  async findPasswordReset(token: string): Promise<PasswordReset | null> {
    const context = await this.auth.$context;
    const verification = await context.internalAdapter.findVerificationValue(
      `${PASSWORD_RESET_IDENTIFIER_PREFIX}${token}`,
    );
    return verification
      ? { accountId: verification.value, expiresAt: new Date(verification.expiresAt) }
      : null;
  }

  async resetPassword(token: string, newPassword: string): Promise<'reset' | 'invalid'> {
    try {
      await this.auth.api.resetPassword({ body: { token, newPassword } });
      return 'reset';
    } catch (error) {
      if (errorCode(error) === BETTER_AUTH_ERRORS.invalidToken) {
        return 'invalid';
      }
      throw error;
    }
  }

  private async issued(token: string): Promise<IssuedSession> {
    const session = await this.findSession(token);
    if (!session) {
      throw new Error('The session just issued could not be read');
    }
    return { token, expiresAt: session.expiresAt, accountId: session.accountId };
  }
}
