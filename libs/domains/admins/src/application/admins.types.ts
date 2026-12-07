import type { Admin } from '../domain/admin.js';
import type { AdminSession } from '../domain/admin-session.js';
import type { AdminRole } from '../domain/admins.types.js';

export type Clock = () => Date;

export interface AdminRepository {
  hasAny(): Promise<boolean>;
  list(): Promise<Admin[]>;
  findById(id: string): Promise<Admin | null>;
  findByEmail(email: string): Promise<Admin | null>;
  // False, storing nothing, when another admin has the email.
  insert(admin: Admin): Promise<boolean>;
  save(admin: Admin): Promise<void>;
}

// The admins as seen while role changes and removals are serialized: the owner count read there
// stays true until the change is stored.
export interface LockedAdmins {
  findById(id: string): Promise<Admin | null>;
  countOwners(): Promise<number>;
  save(admin: Admin): Promise<void>;
  // Their sessions end with them.
  remove(id: string): Promise<void>;
}

export interface AdminRoster {
  locked<T>(work: (admins: LockedAdmins) => Promise<T>): Promise<T>;
}

export interface AdminSessionRepository {
  create(session: AdminSession): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<AdminSession | null>;
  save(session: AdminSession): Promise<void>;
  deleteByTokenHash(tokenHash: string): Promise<void>;
  // Every session of an admin, but the one given.
  deleteForAdmin(adminId: string, exceptSessionId?: string): Promise<void>;
}

// The first run (ADR-015 § 4): setup tokens exist only while the instance has no admin.
export interface AdminSetupStore {
  // Stores a token's digest; false, storing nothing, once an admin exists.
  issueToken(tokenHash: string, now: Date): Promise<boolean>;
  // Atomically, whatever the concurrency: creates the owner if no admin exists and the token is
  // one of the issued ones, then withdraws every setup token. False when nothing was created.
  createOwner(tokenHash: string, owner: Admin): Promise<boolean>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
  // Spends the time of a verification against no account: an unknown email answers as slowly as
  // a wrong password.
  verifyNothing(password: string): Promise<void>;
}

// Random bearer secrets (setup and session tokens), and what is kept of them.
export interface SecretTokens {
  generate(): string;
  // The digest stored at rest, to find a token without storing it.
  digest(token: string): string;
  // The CSRF token bound to a session token: knowing it gives nothing of the session.
  csrfOf(sessionToken: string): string;
}

// One-time sign-in tokens opened by the cloud operator (#325).
export interface AdminSignInTokenStore {
  // Spends the token: the admin it opened a sign-in for, if it exists and has not expired.
  consume(tokenHash: string, now: Date): Promise<string | null>;
}

export interface ExchangeSignInTokenInput {
  token: string;
  clientIp: string;
}

// The token written to the logs, and whether the configured one is accepted too (#318).
export interface IssuedSetupToken {
  token: string;
  configuredAccepted: boolean;
}

export interface SignInInput {
  email: string;
  password: string;
  clientIp: string;
}

export interface CompleteSetupInput {
  token: string;
  email: string;
  name: string;
  password: string;
  clientIp: string;
}

// What a signed-in admin's browser receives once: the session token goes into an HttpOnly
// cookie, the CSRF token to the console's script.
export interface OpenedAdminSession {
  admin: Admin;
  session: AdminSession;
  token: string;
  csrfToken: string;
}

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  sessionId: string;
  sessionExpiresAt: Date;
  csrfToken: string;
  // False for an admin the cloud operator manages, who has no password (#325).
  passwordSignIn: boolean;
}

export interface CreateAdminInput {
  email: string;
  name: string;
  role: AdminRole;
  // The initial password, given to the new admin by the owner out of band.
  password: string;
}

export interface ChangeOwnPasswordInput {
  adminId: string;
  sessionId: string;
  currentPassword: string;
  newPassword: string;
}

// An application the person administers, with their role in it (#326).
export interface AdminApplication {
  id: string;
  slug: string;
  name: string;
  role: AdminRole;
  // The instance's default application: the only one of a self-hosted instance.
  isDefault: boolean;
}

// The applications of one person, whatever the request's application.
export interface AdminApplicationDirectory {
  listFor(adminId: string): Promise<AdminApplication[]>;
}
