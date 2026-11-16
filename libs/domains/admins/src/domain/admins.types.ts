import type { ADMIN_ROLES } from './admins.constants.js';

export type AdminRole = (typeof ADMIN_ROLES)[number];

export interface AdminState {
  id: string;
  // Lowercased: one account per address.
  email: string;
  name: string;
  role: AdminRole;
  // The password's scrypt hash, never the password.
  passwordHash: string;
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
