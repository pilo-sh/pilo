import type { ImageContentType } from '@pilo/images';
import type { RateLimiter } from '@pilo/rate-limit';
import type { Account } from '../domain/account.js';
import type { ACCOUNT_STATUSES } from './identity.constants.js';
import type { AttemptCounter } from '../domain/attempt-counter.js';
import type { IdentitySettings } from '../domain/identity-settings.js';
import type { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import type {
  AccessLevel,
  AccountDeletionBlock,
  AttemptPolicy,
  AttemptReservation,
  AuthenticationMethod,
  EarlyAccessStatus,
  IdentitySettingsChanges,
  OAuthProviderId,
  OAuthProviderOptions,
  OAuthProviderType,
  ProfileChanges,
  SecondFactorProof,
  SessionAssurance,
  SessionDevice,
  SessionRevocationReason,
  SignInMethod,
  SignInMethods,
  TwoFactorChallenge,
  TwoFactorEnrolment,
} from '../domain/identity.types.js';

// Ports implemented by the infrastructure layer.

export interface IssuedSession {
  token: string;
  expiresAt: Date;
  accountId: string;
}

// A session of the account as stored, with what its sign-in told of the visitor (ADR-028 § 4).
export interface ListedSession extends SessionInfo {
  ipAddress: string | null;
  userAgent: string | null;
}

// The visitor a session is opened for, as the application forwards it (X-Client-IP,
// X-Client-User-Agent).
export interface SessionClient {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface SessionInfo {
  sessionId: string;
  accountId: string;
  expiresAt: Date;
  createdAt: Date;
  // Its last use, known to the application's `extendAfterHours` (ADR-028 § 5).
  lastActiveAt: Date;
  assurance: SessionAssurance;
}

// The first step was passed by an account with two-factor authentication on (#432): no session
// was opened, and none is until the second step is (`openSession`).
export interface SecondFactorRequired {
  status: 'second-factor-required';
  accountId: string;
}

export type PasswordSignInResult =
  | { status: 'signed-in'; session: IssuedSession }
  | SecondFactorRequired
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
  | SecondFactorRequired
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
  | SecondFactorRequired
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
  // Opens a session for an account that just proved its second factor (#432): the only way a
  // session opens for an account with two-factor authentication on. Every other operation that
  // would open one answers `second-factor-required` instead, and opens none.
  // methods: how the first and the second step were passed (ADR-028 § 3).
  openSession(accountId: string, methods: AuthenticationMethod[]): Promise<IssuedSession>;
  // The session proved a second factor (two-factor turned on within it): it records the step.
  recordSecondFactor(sessionId: string, method: AuthenticationMethod): Promise<void>;
  signOut(token: string): Promise<void>;
  // Ends every session of the account (an admin's suspension or request).
  revokeSessions(accountId: string, reason: SessionRevocationReason): Promise<void>;
  // Ends the account's sessions but the one given: the person stays signed in where they act.
  revokeOtherSessions(
    accountId: string,
    keptSessionId: string,
    reason: SessionRevocationReason,
  ): Promise<void>;
  // Ends one session of the account (ADR-028 § 4); false when it has no such session.
  revokeSession(accountId: string, sessionId: string): Promise<boolean>;
  // The account's sessions still open, newest first (ADR-028 § 4).
  listSessions(accountId: string): Promise<ListedSession[]>;
  // Spends every password reset link sent to the account (#497): one sent before its address or
  // its password changed resets nothing afterwards.
  revokePasswordResets(accountId: string): Promise<void>;
  // Whether this is the password of the session's account; false without a password.
  checkPassword(sessionToken: string, password: string): Promise<boolean>;
  // Sets the new password when the current one is right; sessions are left as they are.
  changePassword(
    sessionToken: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<'changed' | 'invalid'>;
  // A session past the application's lifetimes is not found; a used one is extended (ADR-028 § 5).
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
  // Forgets the code sent to the account for this change.
  cancelEmailChange(accountId: string, newEmail: string): Promise<void>;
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
  // Writes what the person changes about themselves (first name, photo, locale), and nothing
  // else: a profile write never undoes an admin's change of access or suspension (#497).
  saveProfile(account: Account): Promise<void>;
  // Writes what an admin decides (access, suspension), and nothing else.
  saveStanding(account: Account): Promise<void>;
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
  // Counts an attempt before it is checked, in one statement (#432): of several at once each is
  // counted, the one that reaches the policy's maximum locks the subject, and none is let
  // through once it is locked. The caller starts the count over when the attempt was right.
  reserve(policy: AttemptPolicy, subject: string, now: Date): Promise<AttemptReservation>;
}

// The two-factor authentication of accounts (#432). Every change is one statement that holds its
// own condition, so two requests at once never both pass.
export interface TwoFactorRepository {
  find(accountId: string): Promise<TwoFactorEnrolment | null>;
  // Creates or replaces the pending secret; false when two-factor is already on (nothing changes).
  savePending(accountId: string, encryptedSecret: string, now: Date): Promise<boolean>;
  // Turns the pending setup on, with the step its first code was for and its recovery codes; false
  // when nothing is pending.
  enable(
    accountId: string,
    usedStep: number,
    recoveryCodeHashes: string[],
    now: Date,
  ): Promise<boolean>;
  // Remembers the step a code was accepted for; false when that step, or a later one, was already
  // accepted (a replayed code), or when two-factor is not on.
  acceptStep(accountId: string, step: number, now: Date): Promise<boolean>;
  // Removes a recovery code and answers how many are left; null when it was not there (any more).
  spendRecoveryCode(accountId: string, hash: string, now: Date): Promise<number | null>;
  // false when two-factor is not on.
  replaceRecoveryCodes(accountId: string, hashes: string[], now: Date): Promise<boolean>;
  // Removes the secret and the recovery codes, pending or on. What it removed, if anything.
  delete(accountId: string): Promise<TwoFactorEnrolment | null>;
}

export interface TwoFactorChallengeRepository {
  // Also forgets the account's expired challenges.
  create(challenge: TwoFactorChallenge, now: Date): Promise<void>;
  find(tokenHash: string): Promise<TwoFactorChallenge | null>;
  // Takes one of the challenge's tries before a code is checked, in one statement: how many are
  // taken so far; null when the challenge is gone or has none left. Of several requests at once,
  // no more than `maxTries` ever get one.
  spendTry(tokenHash: string, maxTries: number): Promise<number | null>;
  // Spends the challenge; false when another request already did.
  consume(tokenHash: string): Promise<boolean>;
  deleteOf(accountId: string): Promise<void>;
}

// Secrets, codes and tokens of two-factor authentication (#432). Implemented in the
// infrastructure with the platform's cryptography only.
export interface TwoFactorCodes {
  // A new TOTP secret, as authenticator applications take it (base32).
  newSecret(): string;
  // The `otpauth://` URL an authenticator application reads (the caller draws the QR code).
  otpauthUrl(input: { secret: string; issuer: string; account: string }): string;
  // The time step this code is for, among the previous, the current and the next one (clock
  // drift); null when it is none of them.
  stepOf(secret: string, code: string, now: Date): number | null;
  newRecoveryCodes(): string[];
  // The stored form of a recovery code of an account: a keyed hash.
  recoveryCodeHash(accountId: string, recoveryCode: string): string;
  // Whether a hash is among stored ones, compared in constant time.
  holds(hashes: readonly string[], hash: string): boolean;
  // A pending token and its stored form (a digest).
  newPendingToken(): { token: string; hash: string };
  pendingTokenHash(token: string): string;
}

// What the application calls itself, for the issuer an authenticator application shows (#432).
// Provided by apps/api.
export interface ApplicationNaming {
  displayName(): Promise<string>;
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

// Tells the account's address that two-factor authentication was turned on, or off (#432).
export interface TwoFactorChangedNotice {
  email: string;
  firstName: string;
  locale: string;
}

// Emails sent by the identity domain (codes, reset links). Implemented outside the domain.
// An address another domain let in ahead of its sign-up (early access, #221): its account is
// created with access whatever the instance's sign-up access. `status`: where the address stands
// in early access, null without a request (#507).
export interface SignUpInvitations {
  isInvited(email: string): Promise<boolean>;
  status(email: string): Promise<EarlyAccessStatus | null>;
}

export interface IdentityEmailNotifier {
  sendVerificationCode(code: VerificationCode): Promise<void>;
  sendPasswordResetLink(link: PasswordResetLink): Promise<void>;
  sendPasswordChanged(notice: PasswordChangedNotice): Promise<void>;
  sendSignInMethodLinked(notice: SignInMethodLinkedNotice): Promise<void>;
  sendSignInMethodUnlinked(notice: SignInMethodUnlinkedNotice): Promise<void>;
  sendEmailChangeCode(code: EmailChangeCode): Promise<void>;
  sendEmailChanged(notice: EmailChangedNotice): Promise<void>;
  sendTwoFactorEnabled(notice: TwoFactorChangedNotice): Promise<void>;
  sendTwoFactorDisabled(notice: TwoFactorChangedNotice): Promise<void>;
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

// The current session as the application reads it: `recent` tells whether its sign-in is recent
// enough for the changes that need one (#32).
export interface CurrentSessionState extends CurrentSession {
  recent: boolean;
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

export interface StartTwoFactorSetupInput {
  sessionToken: string;
  // Required when the account has a password; without one, a recent sign-in stands in (#32).
  currentPassword: string | undefined;
  clientIp: string;
}

export interface TwoFactorSetup {
  secret: string;
  otpauthUrl: string;
}

export interface EnableTwoFactorInput {
  sessionToken: string;
  code: string;
  clientIp: string;
}

export interface RegenerateRecoveryCodesInput {
  sessionToken: string;
  // Required when the account has a password; without one, a recent sign-in stands in (#32).
  currentPassword: string | undefined;
  clientIp: string;
}

export type DisableTwoFactorInput = {
  sessionToken: string;
  // Required when the account has a password; without one, a recent sign-in stands in (#32).
  currentPassword: string | undefined;
  clientIp: string;
} & SecondFactorProof;

export type CompleteTwoFactorInput = { pendingToken: string; clientIp: string } & SecondFactorProof;

// A sign-in completed by its second step. `recoveryCodesRemaining`: how many recovery codes are
// left when one was just spent; null when a code of the authenticator application was used.
export interface SecondStepSignedIn extends SignedIn {
  recoveryCodesRemaining: number | null;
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

// An uploaded avatar, its metadata already removed (ADR-027).
export interface StoredAvatar {
  id: string;
  contentType: ImageContentType;
  bytes: Buffer;
  digest: string;
  createdAt: Date;
}

// Where uploaded avatars are kept: PostgreSQL today, behind this port (ADR-027 § 1).
export interface AccountAvatarStore {
  // Replaces the account's stored avatar, if any.
  replace(accountId: string, avatar: StoredAvatar): Promise<void>;
  remove(accountId: string): Promise<void>;
  // The avatar a public request names by its id, whatever its application; null when unknown.
  findPresented(avatarId: string): Promise<StoredAvatar | null>;
}

export interface ChangeMyAvatarInput {
  sessionToken: string;
  bytes: Buffer;
}

// A session as its owner sees it (ADR-028 § 4): never its token, never the full address.
export interface MySessionView {
  id: string;
  current: boolean;
  createdAt: Date;
  lastActiveAt: Date;
  // When it ends if it is not used again, under the current lifetimes.
  expiresAt: Date;
  mfa: boolean;
  approximateAddress: string | null;
  device: SessionDevice;
}

export interface RevokeMySessionInput {
  sessionToken: string;
  sessionId: string;
}
