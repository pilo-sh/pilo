import type { RateLimiter, RateLimitRule } from '@pilo/rate-limit';
import type { AccountDeletionBlocker } from '../domain/identity.types.js';
import { RateLimitExceededError } from '@pilo/rate-limit';
import { Account } from '../domain/account.js';
import { AttemptCounter } from '../domain/attempt-counter.js';
import { IdentitySettings } from '../domain/identity-settings.js';
import { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import type { AccessLevel, OAuthProviderId, SignInMethod } from '../domain/identity.types.js';
import type {
  AccountReferences,
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  CodeVerificationResult,
  OAuthCallback,
  IdentityEmailNotifier,
  OAuthProviderRepository,
  OAuthResult,
  PasswordChangedNotice,
  PasswordResetLink,
  SignInMethodLinkedNotice,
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
  readonly sentCodes: string[] = [];
  readonly resets = new Map<string, { accountId: string; expiresAt: Date }>();
  readonly sentResetTokens: string[] = [];
  // Result the fake provider callback gives (signed-in creates or reuses an OAuth account).
  oauthOutcome: OAuthResult['status'] = 'signed-in';
  readonly oauthStarts: { provider: OAuthProviderId; locale: string }[] = [];
  expiredCodes = new Set<string>();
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
      firstName: input.firstName,
      avatarUrl: null,
      locale: input.locale,
      access: input.access,
      emailVerifiedAt: null,
      lastSignedInAt: null,
      suspendedAt: null,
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
    return { status: 'verified', session: this.issue(account.id) };
  }

  async signInWithPassword(email: string, password: string): Promise<PasswordSignInResult> {
    const account = [...this.accounts.values()].find((candidate) => candidate.email === email);
    if (!account || this.passwords.get(account.id) !== password) {
      return { status: 'invalid' };
    }
    if (!account.emailVerified) {
      return { status: 'unverified' };
    }
    return { status: 'signed-in', session: this.issue(account.id) };
  }

  async signOut(token: string) {
    this.sessions.delete(token);
  }

  async revokeSessions(accountId: string) {
    for (const [token, session] of this.sessions) {
      if (session.accountId === accountId) {
        this.sessions.delete(token);
      }
    }
  }

  async revokeOtherSessions(accountId: string, keptSessionId: string) {
    for (const [token, session] of this.sessions) {
      if (session.accountId === accountId && session.sessionId !== keptSessionId) {
        this.sessions.delete(token);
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
    for (const [sessionToken, session] of this.sessions) {
      if (session.accountId === reset.accountId) {
        this.sessions.delete(sessionToken);
      }
    }
    return 'reset';
  }

  async startOAuth(provider: OAuthProviderId, locale: string): Promise<OAuthStart> {
    this.oauthStarts.push({ provider, locale });
    return { url: `https://${provider}.example.com/authorize?state=state_1`, state: 'state_1' };
  }

  async completeOAuth(provider: OAuthProviderId, callback: OAuthCallback): Promise<OAuthResult> {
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
        firstName: 'OAuth',
        avatarUrl: null,
        locale,
        access: 'GRANTED',
        emailVerifiedAt: this.now(),
        lastSignedInAt: null,
        suspendedAt: null,
        createdAt: this.now(),
        updatedAt: this.now(),
      };
      this.accounts.set(account.id, account);
    }
    return { status: 'signed-in', session: this.issue(account.id) };
  }

  // AccountRepository

  async findById(id: string) {
    const state = this.accounts.get(id);
    return state ? Account.restore(state) : null;
  }

  async findByIds(ids: string[]) {
    return ids.flatMap((id) => {
      const state = this.accounts.get(id);
      return state ? [Account.restore(state)] : [];
    });
  }

  async findByEmail(email: string) {
    const state = [...this.accounts.values()].find((candidate) => candidate.email === email);
    return state ? Account.restore(state) : null;
  }

  async signInMethods(accountId: string): Promise<SignInMethod[]> {
    return this.passwords.has(accountId) ? ['password'] : ['github'];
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
      .map((state) => Account.restore(state));
  }

  async save(account: Account) {
    this.accounts.set(account.id, account.toState());
  }

  async deleteUnverified(accountId: string) {
    this.accounts.delete(accountId);
  }

  private issue(accountId: string): IssuedSession {
    this.sequence += 1;
    const token = `token_${this.sequence}`;
    const expiresAt = new Date(this.now().getTime() + 86_400_000);
    this.sessions.set(token, { sessionId: `ses_${this.sequence}`, accountId, expiresAt });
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

// What other domains hold about accounts: a blocker per account, and the released ones.
export class InMemoryAccountReferences implements AccountReferences {
  readonly blockers = new Map<string, AccountDeletionBlocker>();
  readonly released: string[] = [];

  async blockerOf(accountId: string) {
    return this.blockers.get(accountId) ?? null;
  }

  async release(accountId: string) {
    this.released.push(accountId);
  }
}

// The emails the identity domain asked for, in order.
export class InMemoryIdentityNotifier implements IdentityEmailNotifier {
  readonly sent: { type: string; email: string; [key: string]: unknown }[] = [];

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
}

export class InMemorySignUpInvitations implements SignUpInvitations {
  readonly emails = new Set<string>();

  async isInvited(email: string) {
    return this.emails.has(email);
  }
}
