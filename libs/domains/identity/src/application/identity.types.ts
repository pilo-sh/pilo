import type { Account } from '../domain/account.js';
import type { AttemptCounter } from '../domain/attempt-counter.js';
import type { IdentitySettings } from '../domain/identity-settings.js';
import type {
  AccessLevel,
  IdentitySettingsChanges,
  ProfileChanges,
  SignInMethod,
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

export type CodeVerificationResult =
  | { status: 'verified'; session: IssuedSession }
  | { status: 'invalid' }
  | { status: 'expired' };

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
  findSession(token: string): Promise<SessionInfo | null>;
  // Emails a reset link to the account (through the identity email notifier).
  requestPasswordReset(email: string): Promise<void>;
  findPasswordReset(token: string): Promise<PasswordReset | null>;
  // Sets the new password, consumes the token and revokes every session of the account.
  resetPassword(token: string, newPassword: string): Promise<'reset' | 'invalid'>;
}

export interface AccountRepository {
  findById(id: string): Promise<Account | null>;
  findByEmail(email: string): Promise<Account | null>;
  signInMethods(accountId: string): Promise<SignInMethod[]>;
  save(account: Account): Promise<void>;
  // Removes an account whose email was never verified (an abandoned sign-up).
  deleteUnverified(accountId: string): Promise<void>;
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

// Emails sent by the identity domain (codes, reset links). Implemented outside the domain.
export interface IdentityEmailNotifier {
  sendVerificationCode(code: VerificationCode): Promise<void>;
  sendPasswordResetLink(link: PasswordResetLink): Promise<void>;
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

export interface UpdateProfileInput {
  sessionToken: string;
  changes: ProfileChanges;
}
