import type { RateLimiter } from '@pilo/rate-limit';
import type { Account } from '../domain/account.js';
import type { ACCOUNT_STATUSES } from './identity.constants.js';
import type { AttemptCounter } from '../domain/attempt-counter.js';
import type { IdentitySettings } from '../domain/identity-settings.js';
import type { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import type {
  AccessLevel,
  AccountDeletionBlock,
  IdentitySettingsChanges,
  OAuthProviderId,
  OAuthProviderOptions,
  OAuthProviderType,
  ProfileChanges,
  SignInMethod,
  SignInMethods,
} from '../domain/identity.types.js';

// Ports implemented by the infrastructure layer.

export interface IssuedSession {
  token: string;
  expiresAt: Date;
  accountId: string;
}

export interface SessionInfo {
  sessionId: string;
  accountId: string;
  expiresAt: Date;
}

export type PasswordSignInResult =
  | { status: 'signed-in'; session: IssuedSession }
  | { status: 'invalid' }
  | { status: 'unverified' };

export interface PasswordReset {
  accountId: string;
  expiresAt: Date;
}

export interface OAuthStart {
  // Provider authorization URL to send the browser to.
  url: string;
  // To bind to the browser (e.g. in a cookie) and give back with the callback.
  state: string;
}

export interface OAuthCallback {
  state: string;
  code?: string;
  // Error reported by the provider on the callback (e.g. `access_denied`).
  error?: string;
  // Apple only: the `user` JSON it posts on the first sign-in (the name is only sent then).
  user?: string;
}

export type OAuthResult =
  | { status: 'signed-in'; session: IssuedSession }
  | { status: 'denied' }
  | { status: 'state-invalid' }
  | { status: 'email-already-used' }
  | { status: 'email-missing' }
  | { status: 'failed'; reason: string };

// The outcome of linking a provider to a signed-in account (#424). `state-invalid`: unknown, used
// or expired, or started by another session or account, or for a sign-in.
export type ProviderLinkResult =
  | { status: 'linked' }
  | { status: 'denied' }
  | { status: 'state-invalid' }
  | { status: 'already-linked' }
  | { status: 'identity-in-use' }
  | { status: 'email-missing' }
  | { status: 'failed'; reason: string };

// The session and the account a provider link was started by (#424).
export interface ProviderLinkOwner {
  accountId: string;
  sessionId: string;
}

export type CodeVerificationResult =
  | { status: 'verified'; session: IssuedSession }
  | { status: 'invalid' }
  | { status: 'expired' };

export type EmailChangeResult = 'changed' | 'invalid' | 'expired' | 'taken';

// Authentication mechanisms (passwords, codes, sessions): Better Auth behind this port (ADR-003).
export interface Authenticator {
  // Creates an account whose email is not verified yet and sends it a verification code.
  createUnverifiedAccount(input: {
    email: string;
    password: string;
    firstName: string;
    locale: string;
    access: AccessLevel;
  }): Promise<void>;
  sendVerificationCode(email: string): Promise<void>;
  verifyEmailCode(email: string, code: string): Promise<CodeVerificationResult>;
  signInWithPassword(email: string, password: string): Promise<PasswordSignInResult>;
  signOut(token: string): Promise<void>;
  // Ends every session of the account (an admin's suspension or request).
  revokeSessions(accountId: string): Promise<void>;
  // Ends the account's sessions but the one given: the person stays signed in where they act.
  revokeOtherSessions(accountId: string, keptSessionId: string): Promise<void>;
  // Whether this is the password of the session's account; false without a password.
  checkPassword(sessionToken: string, password: string): Promise<boolean>;
  // Sets the new password when the current one is right; sessions are left as they are.
  changePassword(
    sessionToken: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<'changed' | 'invalid'>;
  findSession(token: string): Promise<SessionInfo | null>;
  // Emails a code to the new address the session's account asks for (through the identity email
  // notifier). A code sent before stays valid until cancelEmailChange.
  startEmailChange(sessionToken: string, newEmail: string): Promise<void>;
  // With the right code the account's address becomes the new one, verified, and its pending
  // change is over. `taken`: another account took the address meanwhile.
  verifyEmailChange(
    sessionToken: string,
    newEmail: string,
    code: string,
  ): Promise<EmailChangeResult>;
  // Forgets the code sent for this change.
  cancelEmailChange(email: string, newEmail: string): Promise<void>;
  // Emails a reset link to the account (through the identity email notifier).
  requestPasswordReset(email: string): Promise<void>;
  findPasswordReset(token: string): Promise<PasswordReset | null>;
  // Sets the new password, consumes the token and revokes every session of the account.
  resetPassword(token: string, newPassword: string): Promise<'reset' | 'invalid'>;
  // OAuth with a provider configured by the instance. New accounts take the instance
  // sign-up access and the given locale; an address already used by another account is
  // never linked implicitly.
  startOAuth(provider: OAuthProviderId, locale: string): Promise<OAuthStart>;
  // A state started to link a provider never signs in: `state-invalid`.
  completeOAuth(provider: OAuthProviderId, callback: OAuthCallback): Promise<OAuthResult>;
  // Linking a provider to the session's account (#424): the provider URL, and a state bound to
  // that session and that account.
  startProviderLink(sessionToken: string, provider: OAuthProviderId): Promise<OAuthStart>;
  // Completes a link its owner started, and only that: a sign-in's state, another session's or
  // another account's is `state-invalid` and stays as it was. Never signs anybody in, never
  // changes the account's address, never moves an identity from an account to another.
  completeProviderLink(
    provider: OAuthProviderId,
    callback: OAuthCallback,
    owner: ProviderLinkOwner,
  ): Promise<ProviderLinkResult>;
}

export interface OAuthProviderRepository {
  list(): Promise<OAuthProviderSettings[]>;
  find(provider: OAuthProviderId): Promise<OAuthProviderSettings | null>;
  save(settings: OAuthProviderSettings): Promise<void>;
  // false when the provider was not configured.
  delete(provider: OAuthProviderId): Promise<boolean>;
}

export interface AccountRepository {
  findById(id: string): Promise<Account | null>;
  findByEmail(email: string): Promise<Account | null>;
  findByIds(ids: string[]): Promise<Account[]>;
  signInMethods(accountId: string): Promise<SignInMethod[]>;
  // The sign-in methods of several accounts (admin's accounts list).
  signInMethodsOf(accountIds: string[]): Promise<Map<string, SignInMethod[]>>;
  // Whether the account has a password, and its provider identities, oldest first (#424).
  describeSignInMethods(accountId: string): Promise<SignInMethods>;
  // Removes the account's identities at a provider, unless they are its only way to sign in;
  // two removals at once never leave it without any (#424).
  unlinkProvider(accountId: string, provider: OAuthProviderId): Promise<UnlinkProviderResult>;
  // Deletes the account with its sessions and sign-in methods (database cascade).
  delete(accountId: string): Promise<void>;
  // Accounts newest first, for the admin (#216).
  list(criteria: AccountListCriteria): Promise<Account[]>;
  save(account: Account): Promise<void>;
  // Writes the address the account asks for, or none (#404), and nothing else.
  savePendingEmail(account: Account): Promise<void>;
  // Removes an account whose email was never verified (an abandoned sign-up).
  deleteUnverified(accountId: string): Promise<void>;
}

export type UnlinkProviderResult = 'unlinked' | 'not-linked' | 'last-method';

export interface AccountListCriteria {
  // Start of the (normalized) email address.
  emailPrefix?: string;
  access?: AccessLevel;
  status?: AccountStatus;
  // Only accounts created before this one (its id), for the next page.
  before?: string;
  limit: number;
}

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

// What the other domains hold about an account (organizations, memberships…), provided by
// apps/api: whether it may be deleted, and letting it go before it is (#216).
export interface AccountReferences {
  blockOf(accountId: string): Promise<AccountDeletionBlock | null>;
  // Idempotent: called again when a deletion is retried. The actor is the person deleting their
  // own account (#404); none when the admin deletes it.
  release(accountId: string, actorAccountId?: string): Promise<void>;
}

export interface ListAccountsInput {
  query?: string;
  access?: AccessLevel;
  status?: AccountStatus;
  before?: string;
  limit?: number;
}

export interface AccountListItem {
  account: Account;
  signInMethods: SignInMethod[];
}

export interface AccountPage {
  items: AccountListItem[];
  // Id to pass as `before` for the next page; null on the last one.
  next: string | null;
}

export interface AttemptCounterRepository {
  find(scope: string, subject: string): Promise<AttemptCounter | null>;
  save(counter: AttemptCounter): Promise<void>;
}

export interface IdentitySettingsRepository {
  get(): Promise<IdentitySettings>;
  save(settings: IdentitySettings): Promise<void>;
}

export interface VerificationCode {
  email: string;
  code: string;
  firstName: string;
  locale: string;
  expiresInMinutes: number;
}

export interface PasswordResetLink {
  email: string;
  resetUrl: string;
  firstName: string;
  locale: string;
  expiresInMinutes: number;
}

// Security notices sent to the account's own address after a change it should know about (#219).
export interface PasswordChangedNotice {
  email: string;
  firstName: string;
  locale: string;
}

// The code proving the new address of an email change, sent to that address (#404).
export interface EmailChangeCode {
  newEmail: string;
  code: string;
  firstName: string;
  locale: string;
  expiresInMinutes: number;
}

// Tells the address an account had before its email change (#404).
export interface EmailChangedNotice {
  previousEmail: string;
  newEmail: string;
  firstName: string;
  locale: string;
}

export interface SignInMethodLinkedNotice {
  email: string;
  firstName: string;
  locale: string;
  // The provider's display name ("Google", the name given to an OIDC provider).
  providerName: string;
}

// Tells the account's address that a provider no longer signs it in (#424).
export interface SignInMethodUnlinkedNotice {
  email: string;
  firstName: string;
  locale: string;
  providerName: string;
}

// Emails sent by the identity domain (codes, reset links). Implemented outside the domain.
// An address another domain let in ahead of its sign-up (early access, #221): its account is
// created with access whatever the instance's sign-up access.
export interface SignUpInvitations {
  isInvited(email: string): Promise<boolean>;
}

export interface IdentityEmailNotifier {
  sendVerificationCode(code: VerificationCode): Promise<void>;
  sendPasswordResetLink(link: PasswordResetLink): Promise<void>;
  sendPasswordChanged(notice: PasswordChangedNotice): Promise<void>;
  sendSignInMethodLinked(notice: SignInMethodLinkedNotice): Promise<void>;
  sendSignInMethodUnlinked(notice: SignInMethodUnlinkedNotice): Promise<void>;
  sendEmailChangeCode(code: EmailChangeCode): Promise<void>;
  sendEmailChanged(notice: EmailChangedNotice): Promise<void>;
}

// Whether the instance may call a provider URL an admin sets (docs/SECURITY.md → Outbound
// connections): asked when a provider is saved. Every call made during a sign-in is checked
// again, on the address it connects to.
export interface OAuthDestinations {
  // False for a URL with credentials, a private host, or a name resolving to a private address.
  allows(url: string): Promise<boolean>;
}

export type Clock = () => Date;

// Use case inputs and results.

export interface EmailCheckResult {
  exists: boolean;
  emailVerified: boolean;
  methods: SignInMethod[];
}

export interface SignUpInput {
  email: string;
  password: string;
  firstName: string;
  locale: string;
  clientIp: string;
}

export interface CodeSentResult {
  email: string;
  // Seconds before another code can be requested.
  retryAfterSeconds: number;
}

export interface SignedIn {
  session: IssuedSession;
  account: Account;
}

export interface CurrentSession {
  session: SessionInfo;
  account: Account;
}

export interface PasswordResetInspection {
  email: string;
  expiresAt: Date;
}

export interface CompletePasswordResetInput {
  token: string;
  newPassword: string;
  clientIp: string;
}

export type UpdateIdentitySettingsInput = IdentitySettingsChanges;

export interface ConfigureOAuthProviderInput {
  provider: OAuthProviderId;
  type: OAuthProviderType;
  displayName?: string;
  clientId: string;
  // Required the first time; omitted afterwards keeps the stored secret (same type only).
  clientSecret?: string;
  // Apple only (.p8 key, PEM): Pilo signs the client secret with it.
  privateKey?: string;
  redirectUri: string;
  enabled: boolean;
  options: OAuthProviderOptions;
}

export interface SignInProvider {
  provider: OAuthProviderId;
  type: OAuthProviderType;
  displayName: string;
}

export interface CompleteOAuthInput extends OAuthCallback {
  provider: OAuthProviderId;
  clientIp: string;
}

export interface ChangeMyPasswordInput {
  sessionToken: string;
  currentPassword: string;
  newPassword: string;
  clientIp: string;
}

export interface DeleteMyAccountInput {
  sessionToken: string;
  currentPassword: string;
  clientIp: string;
}

export interface StartEmailChangeInput {
  sessionToken: string;
  email: string;
  currentPassword: string;
  clientIp: string;
}

export interface VerifyEmailChangeInput {
  sessionToken: string;
  code: string;
  clientIp: string;
}

export interface ListSignInMethodsInput {
  sessionToken: string;
}

export interface StartProviderLinkInput {
  sessionToken: string;
  provider: OAuthProviderId;
  // Required when the account has a password.
  currentPassword?: string;
  clientIp: string;
}

export interface CompleteProviderLinkInput extends OAuthCallback {
  sessionToken: string;
  provider: OAuthProviderId;
  clientIp: string;
}

export interface UnlinkProviderInput {
  sessionToken: string;
  provider: OAuthProviderId;
  // Required when the account has a password.
  currentPassword?: string;
  clientIp: string;
}

// What checking a signed-in person's current password needs (#404).
export interface CurrentPasswordPorts {
  accounts: AccountRepository;
  counters: AttemptCounterRepository;
  rateLimiter: RateLimiter;
  clock: Clock;
}

export interface UpdateProfileInput {
  sessionToken: string;
  changes: ProfileChanges;
}
