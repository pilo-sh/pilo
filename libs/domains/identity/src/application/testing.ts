import type { RateLimiter, RateLimitRule } from '@pilo/rate-limit';
import type { AccountAvatarStore, StoredAvatar } from './identity.types.js';
import type {
  AccountDeletionBlock,
  AuthenticationMethod,
  SessionRevocationReason,
} from '../domain/identity.types.js';
import { RateLimitExceededError } from '@pilo/rate-limit';
import { Account } from '../domain/account.js';
import { AttemptCounter } from '../domain/attempt-counter.js';
import { IdentitySettings } from '../domain/identity-settings.js';
import { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import type {
  AccessLevel,
  AttemptPolicy,
  AttemptReservation,
  OAuthProviderId,
  ProviderIdentity,
  SignInMethod,
  SignInMethods,
  TwoFactorChallenge,
  TwoFactorEnrolment,
} from '../domain/identity.types.js';
import type { SecretCipher } from '@pilo/encryption';
import { SecondStep } from './second-step.js';
import type {
  AccountReferences,
  AccountRepository,
  ApplicationNaming,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  CodeVerificationResult,
  SecondFactorRequired,
  TwoFactorChallengeRepository,
  TwoFactorChangedNotice,
  TwoFactorCodes,
  TwoFactorRepository,
  EmailChangeCode,
  EmailChangedNotice,
  EmailChangeResult,
  OAuthCallback,
  IdentityEmailNotifier,
  OAuthProviderRepository,
  OAuthResult,
  PasswordChangedNotice,
  PasswordResetLink,
  ProviderLinkOwner,
  ProviderLinkResult,
  SignInMethodLinkedNotice,
  SignInMethodUnlinkedNotice,
  UnlinkProviderResult,
  VerificationCode,
  SignUpInvitations,
  OAuthStart,
  IdentitySettingsRepository,
  IssuedSession,
  PasswordSignInResult,
  SessionInfo,
  AccountListCriteria,
} from './identity.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).

export class InMemoryIdentity implements Authenticator, AccountRepository {
  readonly accounts = new Map<string, ReturnType<Account['toState']>>();
  readonly passwords = new Map<string, string>();
  readonly codes = new Map<string, string>();
  readonly sessions = new Map<string, SessionInfo>();
  // What `session.revoked` would tell, in order (ADR-028 § 6).
  readonly revocations: {
    accountId: string;
    sessionIds: string[];
    reason: SessionRevocationReason;
  }[] = [];
  readonly sentCodes: string[] = [];
  readonly resets = new Map<string, { accountId: string; expiresAt: Date }>();
  readonly sentResetTokens: string[] = [];
  // Result the fake provider callback gives (signed-in creates or reuses an OAuth account).
  oauthOutcome: Exclude<OAuthResult['status'], 'second-factor-required'> = 'signed-in';
  readonly oauthStarts: { provider: OAuthProviderId; locale: string }[] = [];
  expiredCodes = new Set<string>();
  // The valid code of each pending email change (`<email>:<new email>`), and every code sent.
  readonly emailChangeCodes = new Map<string, string>();
  readonly sentEmailChangeCodes: { accountId: string; newEmail: string; code: string }[] = [];
  // The code key of each change, by `<account id>:<new email>`.
  private readonly emailChangeOwners = new Map<string, string>();
  // Addresses another account takes between the code check and the change (a race).
  readonly takenAtVerification = new Set<string>();
  // Provider identities linked to accounts (#424). An account without a password and without any
  // signs in with `github` (signInMethods below), as before.
  readonly identities = new Map<string, ProviderIdentity[]>();
  // The links started and not completed yet, by state.
  readonly linkStates = new Map<string, ProviderLinkOwner & { provider: OAuthProviderId }>();
  // What the provider answers when a link is completed: its outcome, and the identity it proves.
  linkOutcome: Exclude<ProviderLinkResult['status'], 'state-invalid'> = 'linked';
  linkedEmail = 'ada@provider.example.com';
  // The accounts with two-factor authentication on (#432), kept by InMemoryTwoFactors: they get
  // a session from `openSession` only, as the session gate of the real authenticator has it.
  readonly twoFactor = new Set<string>();
  private sequence = 0;

  constructor(private readonly now: () => Date) {}

  // Authenticator

  async createUnverifiedAccount(input: {
    email: string;
    password: string;
    firstName: string;
    locale: string;
    access: AccessLevel;
  }) {
    this.sequence += 1;
    const id = `usr_${this.sequence}`;
    this.accounts.set(id, {
      id,
      email: input.email,
      emailVerified: false,
      pendingEmail: null,
      firstName: input.firstName,
      avatarUrl: null,
      locale: input.locale,
      access: input.access,
      emailVerifiedAt: null,
      lastSignedInAt: null,
      suspendedAt: null,
      twoFactor: false,
      createdAt: this.now(),
      updatedAt: this.now(),
    });
    this.passwords.set(id, input.password);
    await this.sendVerificationCode(input.email);
  }

  async sendVerificationCode(email: string) {
    this.sequence += 1;
    const code = String(100000 + this.sequence);
    this.codes.set(email, code);
    this.sentCodes.push(code);
  }

  async verifyEmailCode(email: string, code: string): Promise<CodeVerificationResult> {
    if (this.expiredCodes.has(email)) {
      return { status: 'expired' };
    }
    const account = [...this.accounts.values()].find((candidate) => candidate.email === email);
    if (!account || this.codes.get(email) !== code) {
      return { status: 'invalid' };
    }
    this.accounts.set(account.id, {
      ...account,
      emailVerified: true,
      emailVerifiedAt: account.emailVerifiedAt ?? this.now(),
    });
    return (
      this.gated(account.id) ?? { status: 'verified', session: this.issue(account.id, ['otp']) }
    );
  }

  async signInWithPassword(email: string, password: string): Promise<PasswordSignInResult> {
    const account = [...this.accounts.values()].find((candidate) => candidate.email === email);
    if (!account || this.passwords.get(account.id) !== password) {
      return { status: 'invalid' };
    }
    if (!account.emailVerified) {
      return { status: 'unverified' };
    }
    return (
      this.gated(account.id) ?? { status: 'signed-in', session: this.issue(account.id, ['pwd']) }
    );
  }

  async openSession(accountId: string, methods: AuthenticationMethod[]) {
    return this.issue(accountId, methods, true);
  }

  async recordSecondFactor(sessionId: string, method: AuthenticationMethod) {
    for (const [token, session] of this.sessions) {
      if (session.sessionId === sessionId) {
        const { assurance } = session;
        this.sessions.set(token, {
          ...session,
          assurance: {
            ...assurance,
            methods: [...assurance.methods, method],
            twoFactorAt: this.now(),
          },
        });
      }
    }
  }

  async signOut(token: string) {
    const session = this.sessions.get(token);
    if (session) {
      this.revoke(session.accountId, (candidate) => candidate === session, 'sign_out');
    }
  }

  async revokeSessions(accountId: string, reason: SessionRevocationReason) {
    this.revoke(accountId, () => true, reason);
  }

  async revokeOtherSessions(
    accountId: string,
    keptSessionId: string,
    reason: SessionRevocationReason,
  ) {
    this.revoke(accountId, (session) => session.sessionId !== keptSessionId, reason);
  }

  async revokeSession(accountId: string, sessionId: string) {
    return this.revoke(accountId, (session) => session.sessionId === sessionId, 'revoked') > 0;
  }

  async listSessions(accountId: string) {
    return [...this.sessions.values()]
      .filter((session) => session.accountId === accountId)
      .toReversed()
      .map((session) => Object.assign({}, session, { ipAddress: null, userAgent: null }));
  }

  // Ends the account's sessions that match, and records what `session.revoked` would tell.
  private revoke(
    accountId: string,
    matches: (session: SessionInfo) => boolean,
    reason: SessionRevocationReason,
  ): number {
    const sessionIds: string[] = [];
    for (const [token, session] of this.sessions) {
      if (session.accountId === accountId && matches(session)) {
        this.sessions.delete(token);
        sessionIds.push(session.sessionId);
      }
    }
    if (sessionIds.length > 0) {
      this.revocations.push({ accountId, sessionIds, reason });
    }
    return sessionIds.length;
  }

  async revokePasswordResets(accountId: string) {
    for (const [token, reset] of this.resets) {
      if (reset.accountId === accountId) {
        this.resets.delete(token);
      }
    }
  }

  async checkPassword(sessionToken: string, password: string) {
    const session = this.sessions.get(sessionToken);
    return session !== undefined && this.passwords.get(session.accountId) === password;
  }

  async changePassword(sessionToken: string, currentPassword: string, newPassword: string) {
    const session = this.sessions.get(sessionToken);
    if (!session || this.passwords.get(session.accountId) !== currentPassword) {
      return 'invalid' as const;
    }
    this.passwords.set(session.accountId, newPassword);
    return 'changed' as const;
  }

  async startEmailChange(sessionToken: string, newEmail: string) {
    const session = this.sessions.get(sessionToken);
    const account = session ? this.accounts.get(session.accountId) : undefined;
    if (account) {
      this.sequence += 1;
      const code = String(100000 + this.sequence);
      this.emailChangeCodes.set(`${account.email}:${newEmail}`, code);
      this.emailChangeOwners.set(`${account.id}:${newEmail}`, `${account.email}:${newEmail}`);
      this.sentEmailChangeCodes.push({ accountId: account.id, newEmail, code });
    }
  }

  async verifyEmailChange(
    sessionToken: string,
    newEmail: string,
    code: string,
  ): Promise<EmailChangeResult> {
    const session = this.sessions.get(sessionToken);
    const account = session ? this.accounts.get(session.accountId) : undefined;
    const key = `${account?.email}:${newEmail}`;
    if (this.expiredCodes.has(newEmail)) {
      return 'expired';
    }
    if (!account || this.emailChangeCodes.get(key) !== code) {
      return 'invalid';
    }
    this.emailChangeCodes.delete(key);
    if (this.takenAtVerification.has(newEmail)) {
      return 'taken';
    }
    this.accounts.set(account.id, {
      ...account,
      email: newEmail,
      emailVerified: true,
      pendingEmail: null,
    });
    return 'changed';
  }

  async cancelEmailChange(accountId: string, newEmail: string) {
    // Named by the account, as Better Auth does: found even once the account is deleted.
    const key = this.emailChangeOwners.get(`${accountId}:${newEmail}`);
    if (key !== undefined) {
      this.emailChangeCodes.delete(key);
    }
  }

  async findSession(token: string) {
    return this.sessions.get(token) ?? null;
  }

  async requestPasswordReset(email: string) {
    const account = [...this.accounts.values()].find((candidate) => candidate.email === email);
    if (account) {
      this.sequence += 1;
      const token = `reset_token_${this.sequence}_padding`;
      this.resets.set(token, {
        accountId: account.id,
        expiresAt: new Date(this.now().getTime() + 3_600_000),
      });
      this.sentResetTokens.push(token);
    }
  }

  async findPasswordReset(token: string) {
    return this.resets.get(token) ?? null;
  }

  async resetPassword(token: string, newPassword: string): Promise<'reset' | 'invalid'> {
    const reset = this.resets.get(token);
    if (!reset || reset.expiresAt <= this.now()) {
      return 'invalid';
    }
    this.resets.delete(token);
    this.passwords.set(reset.accountId, newPassword);
    return 'reset';
  }

  async startOAuth(provider: OAuthProviderId, locale: string): Promise<OAuthStart> {
    this.oauthStarts.push({ provider, locale });
    return { url: `https://${provider}.example.com/authorize?state=state_1`, state: 'state_1' };
  }

  async completeOAuth(provider: OAuthProviderId, callback: OAuthCallback): Promise<OAuthResult> {
    // A link's state never signs in, and stays its owner's.
    if (this.linkStates.has(callback.state)) {
      return { status: 'state-invalid' };
    }
    if (callback.error === 'access_denied') {
      return { status: 'denied' };
    }
    if (this.oauthOutcome === 'failed') {
      return { status: 'failed', reason: 'invalid_code' };
    }
    if (this.oauthOutcome !== 'signed-in') {
      return { status: this.oauthOutcome };
    }
    const email = `${provider}-user@example.com`;
    let account = [...this.accounts.values()].find((candidate) => candidate.email === email);
    if (!account) {
      this.sequence += 1;
      const locale = this.oauthStarts.at(-1)?.locale ?? 'en';
      account = {
        id: `usr_${this.sequence}`,
        email,
        emailVerified: true,
        pendingEmail: null,
        firstName: 'OAuth',
        avatarUrl: null,
        locale,
        access: 'GRANTED',
        emailVerifiedAt: this.now(),
        lastSignedInAt: null,
        suspendedAt: null,
        twoFactor: false,
        createdAt: this.now(),
        updatedAt: this.now(),
      };
      this.accounts.set(account.id, account);
    }
    const linked = this.identities.get(account.id) ?? [];
    if (!this.passwords.has(account.id) && !linked.some((one) => one.provider === provider)) {
      this.identities.set(account.id, [...linked, { provider, email, linkedAt: this.now() }]);
    }
    return (
      this.gated(account.id) ?? { status: 'signed-in', session: this.issue(account.id, ['fed']) }
    );
  }

  async startProviderLink(sessionToken: string, provider: OAuthProviderId): Promise<OAuthStart> {
    const session = this.sessions.get(sessionToken);
    if (!session) {
      throw new Error('no session');
    }
    this.sequence += 1;
    const state = `link_state_${this.sequence}`;
    this.linkStates.set(state, {
      provider,
      accountId: session.accountId,
      sessionId: session.sessionId,
    });
    return { url: `https://${provider}.example.com/authorize?state=${state}`, state };
  }

  async completeProviderLink(
    provider: OAuthProviderId,
    callback: OAuthCallback,
    owner: ProviderLinkOwner,
  ): Promise<ProviderLinkResult> {
    const started = this.linkStates.get(callback.state);
    if (
      !started ||
      started.provider !== provider ||
      started.accountId !== owner.accountId ||
      started.sessionId !== owner.sessionId
    ) {
      return { status: 'state-invalid' };
    }
    this.linkStates.delete(callback.state);
    if (callback.error === 'access_denied') {
      return { status: 'denied' };
    }
    if (this.linkOutcome === 'failed') {
      return { status: 'failed', reason: 'invalid_code' };
    }
    if (this.linkOutcome !== 'linked') {
      return { status: this.linkOutcome };
    }
    this.identities.set(owner.accountId, [
      ...(this.identities.get(owner.accountId) ?? []),
      { provider, email: this.linkedEmail, linkedAt: this.now() },
    ]);
    return { status: 'linked' };
  }

  // AccountRepository

  async findById(id: string) {
    const state = this.accounts.get(id);
    return state ? this.restore(state) : null;
  }

  async findByIds(ids: string[]) {
    return ids.flatMap((id) => {
      const state = this.accounts.get(id);
      return state ? [this.restore(state)] : [];
    });
  }

  async findByEmail(email: string) {
    const state = [...this.accounts.values()].find((candidate) => candidate.email === email);
    return state ? this.restore(state) : null;
  }

  async signInMethods(accountId: string): Promise<SignInMethod[]> {
    const providers = (this.identities.get(accountId) ?? []).map((identity) => identity.provider);
    if (this.passwords.has(accountId)) {
      return ['password', ...providers];
    }
    return providers.length > 0 ? providers : ['github'];
  }

  async describeSignInMethods(accountId: string): Promise<SignInMethods> {
    return {
      password: this.passwords.has(accountId),
      providers: [...(this.identities.get(accountId) ?? [])],
    };
  }

  async unlinkProvider(
    accountId: string,
    provider: OAuthProviderId,
  ): Promise<UnlinkProviderResult> {
    const identities = this.identities.get(accountId) ?? [];
    if (!identities.some((identity) => identity.provider === provider)) {
      return 'not-linked';
    }
    const kept = identities.filter((identity) => identity.provider !== provider);
    if (kept.length === 0 && !this.passwords.has(accountId)) {
      return 'last-method';
    }
    this.identities.set(accountId, kept);
    return 'unlinked';
  }

  async delete(accountId: string) {
    const account = this.accounts.get(accountId);
    if (account) {
      this.accounts.delete(accountId);
      for (const [token, session] of this.sessions) {
        if (session.accountId === accountId) {
          this.sessions.delete(token);
        }
      }
    }
  }

  async signInMethodsOf(accountIds: string[]) {
    return new Map(accountIds.map((id) => [id, ['password'] as SignInMethod[]]));
  }

  async list(criteria: AccountListCriteria) {
    return [...this.accounts.values()]
      .filter(
        (state) =>
          (criteria.emailPrefix === undefined || state.email.startsWith(criteria.emailPrefix)) &&
          (criteria.access === undefined || state.access === criteria.access) &&
          (criteria.status === undefined ||
            (criteria.status === 'SUSPENDED') === (state.suspendedAt !== null)) &&
          (criteria.before === undefined || state.id < criteria.before),
      )
      .toSorted((a, b) => b.id.localeCompare(a.id))
      .slice(0, criteria.limit)
      .map((state) => this.restore(state));
  }

  // Each writes its own fields only, as the database does (#497).
  async saveProfile(account: Account) {
    const state = this.accounts.get(account.id);
    if (state) {
      const { firstName, avatarUrl, locale, updatedAt } = account.toState();
      this.accounts.set(account.id, { ...state, firstName, avatarUrl, locale, updatedAt });
    }
  }

  async saveStanding(account: Account) {
    const state = this.accounts.get(account.id);
    if (state) {
      const { access, suspendedAt, updatedAt } = account.toState();
      this.accounts.set(account.id, { ...state, access, suspendedAt, updatedAt });
    }
  }

  async savePendingEmail(account: Account) {
    const state = this.accounts.get(account.id);
    if (state) {
      this.accounts.set(account.id, { ...state, pendingEmail: account.pendingEmail });
    }
  }

  async deleteUnverified(accountId: string) {
    this.accounts.delete(accountId);
  }

  private restore(state: ReturnType<Account['toState']>): Account {
    return Account.restore({ ...state, twoFactor: this.twoFactor.has(state.id) });
  }

  // What a sign-in answers in place of a session for an account with two-factor on.
  private gated(accountId: string): SecondFactorRequired | null {
    return this.twoFactor.has(accountId) ? { status: 'second-factor-required', accountId } : null;
  }

  private issue(
    accountId: string,
    methods: AuthenticationMethod[],
    twoFactor = false,
  ): IssuedSession {
    this.sequence += 1;
    const token = `token_${this.sequence}`;
    const now = this.now();
    const expiresAt = new Date(now.getTime() + 86_400_000);
    this.sessions.set(token, {
      sessionId: `ses_${this.sequence}`,
      accountId,
      expiresAt,
      createdAt: now,
      lastActiveAt: now,
      assurance: { authenticatedAt: now, methods, twoFactorAt: twoFactor ? now : null },
    });
    const account = this.accounts.get(accountId);
    if (account) {
      this.accounts.set(accountId, { ...account, lastSignedInAt: this.now() });
    }
    return { token, expiresAt, accountId };
  }
}

export class InMemoryAttemptCounters implements AttemptCounterRepository {
  readonly rows = new Map<string, ReturnType<AttemptCounter['toState']>>();

  async find(scope: string, subject: string) {
    const row = this.rows.get(`${scope}:${subject}`);
    return row ? AttemptCounter.restore(row) : null;
  }

  async save(counter: AttemptCounter) {
    const state = counter.toState();
    this.rows.set(`${state.scope}:${state.subject}`, state);
  }

  async reserve(policy: AttemptPolicy, subject: string, now: Date): Promise<AttemptReservation> {
    const counter =
      (await this.find(policy.scope, subject)) ?? AttemptCounter.start(policy.scope, subject);
    const lockedFor = counter.lockedFor(now);
    if (lockedFor !== null) {
      return { allowed: false, retryAfterSeconds: lockedFor };
    }
    counter.recordFailure(policy, now);
    await this.save(counter);
    return { allowed: true, failures: counter.toState().failures };
  }
}

export class InMemoryIdentitySettings implements IdentitySettingsRepository {
  state = IdentitySettings.initial().toState();

  constructor(
    passwordResetUrlTemplate: string | null = 'https://app.example.com/reset?token={token}',
  ) {
    this.state = { ...this.state, passwordResetUrlTemplate };
  }

  async get() {
    return IdentitySettings.restore(this.state);
  }

  async save(settings: IdentitySettings) {
    this.state = settings.toState();
  }
}

export class CountingRateLimiter implements RateLimiter {
  readonly hits = new Map<string, number>();

  async consume(rule: RateLimitRule, subject: string) {
    const key = `${rule.name}:${subject}`;
    const hits = (this.hits.get(key) ?? 0) + 1;
    this.hits.set(key, hits);
    if (hits > rule.limit) {
      throw new RateLimitExceededError(rule.name, rule.windowSeconds);
    }
  }

  forget(ruleName: string) {
    for (const key of this.hits.keys()) {
      if (key.startsWith(`${ruleName}:`)) {
        this.hits.delete(key);
      }
    }
  }
}

export class InMemoryOAuthProviders implements OAuthProviderRepository {
  readonly rows = new Map<string, ReturnType<OAuthProviderSettings['toState']>>();

  async list() {
    return [...this.rows.values()].map((row) => OAuthProviderSettings.restore(row));
  }

  async find(provider: OAuthProviderId) {
    const row = this.rows.get(provider);
    return row ? OAuthProviderSettings.restore(row) : null;
  }

  async save(settings: OAuthProviderSettings) {
    this.rows.set(settings.provider, settings.toState());
  }

  async delete(provider: OAuthProviderId) {
    return this.rows.delete(provider);
  }
}

// What other domains hold about accounts: what blocks each one, and the released ones with
// their actor.
export class InMemoryAccountReferences implements AccountReferences {
  readonly blocks = new Map<string, AccountDeletionBlock>();
  readonly released: { accountId: string; actorAccountId: string | null }[] = [];

  async blockOf(accountId: string) {
    return this.blocks.get(accountId) ?? null;
  }

  async release(accountId: string, actorAccountId?: string) {
    this.released.push({ accountId, actorAccountId: actorAccountId ?? null });
  }
}

// The emails the identity domain asked for, in order.
export class InMemoryIdentityNotifier implements IdentityEmailNotifier {
  readonly sent: { type: string; [key: string]: unknown }[] = [];

  async sendVerificationCode(code: VerificationCode) {
    this.sent.push({ type: 'verification-code', ...code });
  }

  async sendPasswordResetLink(link: PasswordResetLink) {
    this.sent.push({ type: 'password-reset', ...link });
  }

  async sendPasswordChanged(notice: PasswordChangedNotice) {
    this.sent.push({ type: 'password-changed', ...notice });
  }

  async sendSignInMethodLinked(notice: SignInMethodLinkedNotice) {
    this.sent.push({ type: 'sign-in-method-linked', ...notice });
  }

  async sendSignInMethodUnlinked(notice: SignInMethodUnlinkedNotice) {
    this.sent.push({ type: 'sign-in-method-unlinked', ...notice });
  }

  async sendEmailChangeCode(code: EmailChangeCode) {
    this.sent.push({ type: 'email-change-code', ...code });
  }

  async sendEmailChanged(notice: EmailChangedNotice) {
    this.sent.push({ type: 'email-changed', ...notice });
  }

  async sendTwoFactorEnabled(notice: TwoFactorChangedNotice) {
    this.sent.push({ type: 'two-factor-enabled', ...notice });
  }

  async sendTwoFactorDisabled(notice: TwoFactorChangedNotice) {
    this.sent.push({ type: 'two-factor-disabled', ...notice });
  }
}

export class InMemorySignUpInvitations implements SignUpInvitations {
  readonly emails = new Set<string>();
  // Addresses with a request not invited yet (#507).
  readonly pending = new Set<string>();

  async isInvited(email: string) {
    return this.emails.has(email);
  }

  async status(email: string) {
    if (this.emails.has(email)) {
      return 'invited' as const;
    }
    return this.pending.has(email) ? ('pending' as const) : null;
  }
}

// Two-factor authentication (#432).

export class InMemoryTwoFactors implements TwoFactorRepository {
  readonly rows = new Map<string, TwoFactorEnrolment>();

  // Keeps the identity's view of who has two-factor on (its sign-ins and its accounts).
  constructor(private readonly identity: InMemoryIdentity) {}

  async find(accountId: string) {
    const row = this.rows.get(accountId);
    return row ? { ...row, recoveryCodeHashes: [...row.recoveryCodeHashes] } : null;
  }

  async savePending(accountId: string, encryptedSecret: string) {
    if (this.rows.get(accountId)?.enabledAt) {
      return false;
    }
    this.rows.set(accountId, {
      accountId,
      encryptedSecret,
      enabledAt: null,
      lastUsedStep: null,
      recoveryCodeHashes: [],
    });
    return true;
  }

  async enable(accountId: string, usedStep: number, recoveryCodeHashes: string[], now: Date) {
    const row = this.rows.get(accountId);
    if (!row || row.enabledAt !== null) {
      return false;
    }
    this.rows.set(accountId, {
      ...row,
      enabledAt: now,
      lastUsedStep: usedStep,
      recoveryCodeHashes: [...recoveryCodeHashes],
    });
    this.identity.twoFactor.add(accountId);
    return true;
  }

  async acceptStep(accountId: string, step: number) {
    const row = this.rows.get(accountId);
    if (!row || row.enabledAt === null || (row.lastUsedStep !== null && row.lastUsedStep >= step)) {
      return false;
    }
    this.rows.set(accountId, { ...row, lastUsedStep: step });
    return true;
  }

  async spendRecoveryCode(accountId: string, hash: string) {
    const row = this.rows.get(accountId);
    if (!row || row.enabledAt === null || !row.recoveryCodeHashes.includes(hash)) {
      return null;
    }
    const left = row.recoveryCodeHashes.filter((stored) => stored !== hash);
    this.rows.set(accountId, { ...row, recoveryCodeHashes: left });
    return left.length;
  }

  async replaceRecoveryCodes(accountId: string, hashes: string[]) {
    const row = this.rows.get(accountId);
    if (!row || row.enabledAt === null) {
      return false;
    }
    this.rows.set(accountId, { ...row, recoveryCodeHashes: [...hashes] });
    return true;
  }

  async delete(accountId: string) {
    const row = this.rows.get(accountId) ?? null;
    this.rows.delete(accountId);
    this.identity.twoFactor.delete(accountId);
    return row;
  }
}

export class InMemoryTwoFactorChallenges implements TwoFactorChallengeRepository {
  readonly rows = new Map<string, TwoFactorChallenge>();

  async create(challenge: TwoFactorChallenge, now: Date) {
    for (const [hash, row] of this.rows) {
      if (row.accountId === challenge.accountId && row.expiresAt <= now) {
        this.rows.delete(hash);
      }
    }
    this.rows.set(challenge.tokenHash, { ...challenge });
  }

  async find(tokenHash: string) {
    const row = this.rows.get(tokenHash);
    return row ? { ...row } : null;
  }

  async spendTry(tokenHash: string, maxTries: number) {
    const row = this.rows.get(tokenHash);
    if (!row || row.failures >= maxTries) {
      return null;
    }
    row.failures += 1;
    return row.failures;
  }

  async consume(tokenHash: string) {
    return this.rows.delete(tokenHash);
  }

  async deleteOf(accountId: string) {
    for (const [hash, row] of this.rows) {
      if (row.accountId === accountId) {
        this.rows.delete(hash);
      }
    }
  }
}

// Readable stand-ins for the cryptography: a secret's code at a time step is `codeAt`, a hash
// names what it hashes. The real ones are tested with the infrastructure (totp.spec.ts).
export class FakeTwoFactorCodes implements TwoFactorCodes {
  private sequence = 0;

  // The code an authenticator application holding this secret shows at this instant.
  static codeAt(secret: string, now: Date, drift = 0): string {
    const step = Math.floor(now.getTime() / 30_000) + drift;
    const seed = [...secret].reduce((sum, character) => sum + character.charCodeAt(0), 0);
    return String((step * 7919 + seed * 104_729) % 1_000_000).padStart(6, '0');
  }

  newSecret() {
    this.sequence += 1;
    return `SECRET${this.sequence}`;
  }

  otpauthUrl(input: { secret: string; issuer: string; account: string }) {
    return `otpauth://totp/${input.issuer}:${input.account}?secret=${input.secret}`;
  }

  stepOf(secret: string, code: string, now: Date) {
    const current = Math.floor(now.getTime() / 30_000);
    const drift = [-1, 0, 1].find((one) => FakeTwoFactorCodes.codeAt(secret, now, one) === code);
    return drift === undefined ? null : current + drift;
  }

  newRecoveryCodes() {
    this.sequence += 1;
    return Array.from({ length: 10 }, (_, index) => `RCV${this.sequence}-CODE${index}`);
  }

  recoveryCodeHash(accountId: string, recoveryCode: string) {
    return `hash(${accountId}:${recoveryCode.replaceAll('-', '').toUpperCase()})`;
  }

  holds(hashes: readonly string[], hash: string) {
    return hashes.includes(hash);
  }

  newPendingToken() {
    this.sequence += 1;
    const token = `pending_token_${this.sequence}`;
    return { token, hash: this.pendingTokenHash(token) };
  }

  pendingTokenHash(token: string) {
    return `digest(${token})`;
  }
}

export class FakeSecretCipher implements SecretCipher {
  encrypt(plaintext: string) {
    return `enc(${plaintext})`;
  }

  decrypt(ciphertext: string) {
    return ciphertext.slice(4, -1);
  }
}

export class InMemoryApplicationNaming implements ApplicationNaming {
  name = 'Acme';

  async displayName() {
    return this.name;
  }
}

// The second step of sign-ins in a test that has no account with two-factor on.
export function secondStepOf(identity: InMemoryIdentity, clock: Clock): SecondStep {
  return new SecondStep(
    identity,
    new InMemoryTwoFactorChallenges(),
    new FakeTwoFactorCodes(),
    clock,
  );
}

// Uploaded avatars by account, with the public lookup of the presented policy (ADR-027).
export class InMemoryAccountAvatars implements AccountAvatarStore {
  readonly byAccount = new Map<string, StoredAvatar>();

  async replace(accountId: string, avatar: StoredAvatar): Promise<void> {
    this.byAccount.set(accountId, avatar);
  }

  async remove(accountId: string): Promise<void> {
    this.byAccount.delete(accountId);
  }

  async findPresented(avatarId: string): Promise<StoredAvatar | null> {
    return [...this.byAccount.values()].find((avatar) => avatar.id === avatarId) ?? null;
  }
}
