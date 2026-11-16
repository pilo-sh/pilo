import type { Admin } from '../domain/admin.js';
import type { AdminSession } from '../domain/admin-session.js';
import type { AdminRole } from '../domain/admins.types.js';

export type Clock = () => Date;

export interface AdminRepository {
  hasAny(): Promise<boolean>;
  findById(id: string): Promise<Admin | null>;
  findByEmail(email: string): Promise<Admin | null>;
  save(admin: Admin): Promise<void>;
}

export interface AdminSessionRepository {
  create(session: AdminSession): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<AdminSession | null>;
  save(session: AdminSession): Promise<void>;
  deleteByTokenHash(tokenHash: string): Promise<void>;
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
}
