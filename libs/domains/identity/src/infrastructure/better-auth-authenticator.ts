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
  ProviderLinkOwner,
  IdentitySettingsRepository,
  ProviderLinkResult,
  SecondFactorRequired,
  SessionInfo,
} from '../application/identity.types.js';
import { sql, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type {
  AccessLevel,
  AuthenticationMethod,
  OAuthProviderId,
} from '../domain/identity.types.js';
import { sessionEndsAt, sessionIsOver, sessionNeedsExtension } from '../domain/session-lifetime.js';
import type { BetterAuthRegistry } from './better-auth-registry.js';
import {
  BETTER_AUTH_ERRORS,
  EMAIL_CHANGE_IDENTIFIER_PREFIX,
  EMAIL_IN_USE_MESSAGE,
  LINK_SESSION_STATE_FIELD,
  OAUTH_CALLBACK_ERRORS,
  OAUTH_ERROR_PARAMETER,
  OAUTH_ERROR_URL,
  OAUTH_FLOW,
  OAUTH_LINK_ERRORS,
  OAUTH_STATE_IDENTIFIER_PREFIX,
  OAUTH_STATE_PARAMETER,
  OAUTH_SUCCESS_URL,
  PASSWORD_RESET_IDENTIFIER_PREFIX,
  ACCOUNT_IDENTITY_FIELD,
  ACCOUNT_MODEL,
  ACCOUNT_PROVIDER_FIELD,
  SESSION_ACCOUNT_FIELD,
  SESSION_GATE,
  SESSION_ID_FIELD,
  SESSION_MODEL,
  VERIFICATION_MODEL,
  VERIFICATION_VALUE_FIELD,
  UNIQUE_VIOLATION_CODE,
  UNKNOWN_OAUTH_FAILURE,
} from './identity.constants.js';
import { authSessions } from './identity.schema.js';
import type {
  BetterAuthInstance,
  OAuthStateIntent,
  SessionGate,
  StoredSessionAssurance,
} from './identity.types.js';
import { sessionAssurance } from './session-assurance.js';
import { linkOwnerOf, sameLinkOwner } from './oauth-state.js';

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

function secondFactorRequired(accountId: string): SecondFactorRequired {
  return { status: 'second-factor-required', accountId };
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

function linkFailure(code: string | null): ProviderLinkResult {
  if (code === OAUTH_LINK_ERRORS.identityInUse) {
    return { status: 'identity-in-use' };
  }
  if (code === OAUTH_LINK_ERRORS.alreadyLinked) {
    return { status: 'already-linked' };
  }
  const failure = oauthFailure(code);
  // A sign-in's refusal that a link never meets: reported as a failure of the provider's answer.
  return failure.status === 'signed-in' ||
    failure.status === 'second-factor-required' ||
    failure.status === 'email-already-used'
    ? { status: 'failed', reason: code ?? UNKNOWN_OAUTH_FAILURE }
    : failure;
}

// Translates Better Auth's server API into the Authenticator port: its models and error
// codes never leave this adapter (ADR-003).
export class BetterAuthAuthenticator implements Authenticator {
  constructor(
    private readonly registry: BetterAuthRegistry,
    private readonly db: Database,
    private readonly settings: IdentitySettingsRepository,
    private readonly clock: () => Date = () => new Date(),
  ) {}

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
    const gate: SessionGate = { methods: ['otp'] };
    try {
      const result = await SESSION_GATE.run(gate, () =>
        auth.api.verifyEmailOTP({ body: { email, otp: code } }),
      );
      if (gate.refusedFor !== undefined) {
        return secondFactorRequired(gate.refusedFor);
      }
      if (!result.token) {
        return { status: 'invalid' };
      }
      return { status: 'verified', session: await this.issued(auth, result.token) };
    } catch (error) {
      if (gate.refusedFor !== undefined) {
        return secondFactorRequired(gate.refusedFor);
      }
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
    const gate: SessionGate = { methods: ['pwd'] };
    try {
      const result = await SESSION_GATE.run(gate, () =>
        auth.api.signInEmail({ body: { email, password } }),
      );
      if (gate.refusedFor !== undefined) {
        return secondFactorRequired(gate.refusedFor);
      }
      return { status: 'signed-in', session: await this.issued(auth, result.token) };
    } catch (error) {
      // The password was right and the session gate refused the session (better-auth.ts): Better
      // Auth reports a session it could not create.
      if (gate.refusedFor !== undefined) {
        return secondFactorRequired(gate.refusedFor);
      }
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

  // Created through Better Auth's own session creation, with its hooks and the hashed storage of
  // the token, inside the one context the session gate lets a two-factor account through.
  async openSession(accountId: string, methods: AuthenticationMethod[]): Promise<IssuedSession> {
    const context = await (await this.registry.current()).$context;
    const session = await SESSION_GATE.run({ secondFactorProvenFor: accountId, methods }, () =>
      context.internalAdapter.createSession(accountId),
    );
    if (!session) {
      throw new Error('The session of a completed second step could not be created');
    }
    return { token: session.token, expiresAt: new Date(session.expiresAt), accountId };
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

  // A reset link is a verification row whose value is the account id (its identifier is a digest
  // of the token). No other verification Pilo uses holds a bare account id: emailed codes hold
  // the code and its attempts, OAuth states a JSON document.
  async revokePasswordResets(accountId: string): Promise<void> {
    const context = await (await this.registry.current()).$context;
    await context.adapter.deleteMany({
      model: VERIFICATION_MODEL,
      where: [{ field: VERIFICATION_VALUE_FIELD, value: accountId }],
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

  // Better Auth names an email change's code by the account and the new address (1.7.16).
  async cancelEmailChange(accountId: string, newEmail: string): Promise<void> {
    const context = await (await this.registry.current()).$context;
    await context.internalAdapter.deleteVerificationByIdentifier(
      `${EMAIL_CHANGE_IDENTIFIER_PREFIX}${accountId}:${newEmail}`,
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
    return this.started(provider, result.url);
  }

  // Better Auth answers the callback with a redirect: to the success URL with a session cookie,
  // or to the error URL with an error code. Both are only read here.
  async completeOAuth(provider: OAuthProviderId, callback: OAuthCallback): Promise<OAuthResult> {
    const auth = await this.registry.refreshed();
    // A state started to link a provider (#424) is not a sign-in: refused, and left to its owner.
    if ((await this.stateIntent(auth, callback.state))?.link) {
      return { status: 'state-invalid' };
    }
    const gate: SessionGate = { methods: ['fed'] };
    const { response, failure } = await SESSION_GATE.run(gate, () =>
      this.runCallback(auth, provider, callback, null),
    );
    // The provider's answer was accepted and the session gate refused the session
    // (better-auth.ts): Better Auth redirects to its error page, which is not read.
    if (gate.refusedFor !== undefined) {
      return secondFactorRequired(gate.refusedFor);
    }
    if (failure !== undefined) {
      return oauthFailure(failure);
    }
    const token = await this.sessionTokenFrom(auth, response);
    return token
      ? { status: 'signed-in', session: await this.issued(auth, token) }
      : { status: 'failed', reason: UNKNOWN_OAUTH_FAILURE };
  }

  // Better Auth's own link of a provider to the session's account. The state it keeps carries the
  // account; the session that asked is added to it.
  async startProviderLink(sessionToken: string, provider: OAuthProviderId): Promise<OAuthStart> {
    const auth = await this.registry.refreshed();
    const session = await this.session(auth, sessionToken);
    if (!session) {
      throw new Error('The session linking a provider could not be read');
    }
    const result = await this.registry.calling(() =>
      auth.api.linkSocialAccount({
        body: {
          provider,
          disableRedirect: true,
          callbackURL: OAUTH_SUCCESS_URL,
          errorCallbackURL: OAUTH_ERROR_URL,
          additionalData: { [LINK_SESSION_STATE_FIELD]: session.sessionId },
        },
        headers: bearer(sessionToken),
      }),
    );
    return this.started(provider, result.url);
  }

  // The state is read before Better Auth consumes it: one that is not this owner's link stays as it
  // was, so nobody else spends it. Better Auth then calls Pilo's gate (better-auth.ts) with the
  // state it consumed, which holds the link to its owner again before anything is written.
  async completeProviderLink(
    provider: OAuthProviderId,
    callback: OAuthCallback,
    owner: ProviderLinkOwner,
  ): Promise<ProviderLinkResult> {
    const auth = await this.registry.refreshed();
    const intent = await this.stateIntent(auth, callback.state);
    if (!intent?.link || !sameLinkOwner(intent.link, owner)) {
      return { status: 'state-invalid' };
    }
    const { failure } = await this.runCallback(auth, provider, callback, owner);
    if (failure !== undefined) {
      return linkFailure(failure);
    }
    return (await this.heldByAnotherAccount(auth, provider, owner.accountId))
      ? { status: 'identity-in-use' }
      : { status: 'linked' };
  }

  // Runs Better Auth's callback for a sign-in (no owner) or for the link of its owner. `failure`
  // is the error code of its redirect, null when it gave none.
  private async runCallback(
    auth: BetterAuthInstance,
    provider: OAuthProviderId,
    callback: OAuthCallback,
    link: ProviderLinkOwner | null,
  ): Promise<{ response: Response; failure?: string | null }> {
    // The token exchange, the user info and the provider's keys are fetched here.
    const response = await OAUTH_FLOW.run({ link }, () =>
      this.registry.calling(() =>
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
      ),
    );
    const location = response.headers.get('location') ?? '';
    return location.startsWith(OAUTH_SUCCESS_URL)
      ? { response }
      : {
          response,
          failure: location ? new URL(location).searchParams.get(OAUTH_ERROR_PARAMETER) : null,
        };
  }

  // What a stored state was started for; null when it is unknown or already used.
  private async stateIntent(
    auth: BetterAuthInstance,
    state: string,
  ): Promise<OAuthStateIntent | null> {
    const context = await auth.$context;
    const verification = await context.internalAdapter.findVerificationValue(
      `${OAUTH_STATE_IDENTIFIER_PREFIX}${state}`,
    );
    if (!verification) {
      return null;
    }
    try {
      return { link: linkOwnerOf(JSON.parse(verification.value)) };
    } catch {
      return null;
    }
  }

  // Two accounts linking the same provider identity at once both pass Better Auth's check: each
  // looks again once its own link is written, and the one that finds the other's gives its own up,
  // so an identity never signs two accounts in.
  private async heldByAnotherAccount(
    auth: BetterAuthInstance,
    provider: OAuthProviderId,
    accountId: string,
  ): Promise<boolean> {
    const context = await auth.$context;
    const identities = (await context.internalAdapter.findAccounts(accountId)).filter(
      (identity) => identity.providerId === provider,
    );
    let shared = false;
    for (const identity of identities) {
      // oxlint-disable-next-line no-await-in-loop
      const holders = await context.adapter.findMany<{ userId: string }>({
        model: ACCOUNT_MODEL,
        where: [
          { field: ACCOUNT_PROVIDER_FIELD, value: provider },
          { field: ACCOUNT_IDENTITY_FIELD, value: identity.accountId },
        ],
      });
      if (holders.some((holder) => holder.userId !== accountId)) {
        shared = true;
        // oxlint-disable-next-line no-await-in-loop
        await context.internalAdapter.deleteAccount(identity.id);
      }
    }
    return shared;
  }

  private started(provider: OAuthProviderId, url: string | undefined): OAuthStart {
    if (!url) {
      throw new Error(`No authorization URL for ${provider}`);
    }
    const state = new URL(url).searchParams.get(OAUTH_STATE_PARAMETER);
    if (!state) {
      throw new Error(`No OAuth state in the authorization URL of ${provider}`);
    }
    return { url, state };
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

  async recordSecondFactor(sessionId: string, method: AuthenticationMethod): Promise<void> {
    await this.db
      .update(authSessions)
      .set({
        twoFactorAt: this.clock(),
        authenticationMethods: sql`trim(coalesce(${authSessions.authenticationMethods}, '') || ' ' || ${method})`,
      })
      .where(eq(authSessions.id, sessionId));
  }

  // Better Auth refuses a session past the end it stores; Pilo also applies the application's
  // current lifetimes, which may have been lowered since, and extends a used session
  // (ADR-028 § 5). A session over is left for Better Auth to clean up, unknown from now on.
  private async session(auth: BetterAuthInstance, token: string): Promise<SessionInfo | null> {
    const result = await auth.api.getSession({ headers: bearer(token) });
    if (!result) {
      return null;
    }
    const stored = result.session as typeof result.session & StoredSessionAssurance;
    const createdAt = new Date(stored.createdAt);
    const times = { createdAt, lastActiveAt: new Date(stored.updatedAt) };
    const { sessions: lifetimes } = await this.settings.get();
    const now = this.clock();
    if (sessionIsOver(times, lifetimes, now)) {
      return null;
    }
    let expiresAt = new Date(stored.expiresAt);
    if (sessionNeedsExtension(times, lifetimes, now)) {
      expiresAt = sessionEndsAt({ createdAt, lastActiveAt: now }, lifetimes);
      await this.db
        .update(authSessions)
        .set({ updatedAt: now, expiresAt })
        .where(eq(authSessions.id, stored.id));
      times.lastActiveAt = now;
    }
    return {
      sessionId: stored.id,
      accountId: stored.userId,
      expiresAt,
      ...times,
      assurance: sessionAssurance(stored, createdAt),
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
