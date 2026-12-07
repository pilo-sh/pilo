import type { ADMIN_ROLES } from './admins.constants.js';

export type AdminRole = (typeof ADMIN_ROLES)[number];

export interface AdminState {
  id: string;
  // Lowercased: one account per address.
  email: string;
  name: string;
  role: AdminRole;
  // The password's scrypt hash, never the password. None for an admin the cloud operator manages
  // (#325): they never sign in with a password.
  passwordHash: string | null;
  // The cloud operator's id for the person (#325); none for an admin of the instance itself.
  externalId: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastSignedInAt: Date | null;
}

export interface AdminSessionState {
  id: string;
  adminId: string;
  // Digest of the session token: the token itself is never stored (ADR-013 § 9).
  tokenHash: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
}
