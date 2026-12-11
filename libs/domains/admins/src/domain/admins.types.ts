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

// An application of the instance, as an operator creates it (ADR-022 § 5).
export interface ApplicationState {
  id: string;
  slug: string;
  name: string;
  createdAt: Date;
}

// An application whose only owner a person is, as their removal is refused for it (#411).
export interface SoleOwnerApplication {
  id: string;
  slug: string;
  name: string;
}

// A person the operator manages (ADR-022 § 4): identified by the operator's id for them, never by
// their email, which is a display copy like their name.
export interface PrincipalProfile {
  externalId: string;
  email: string;
  name: string;
}

// A group of applications, as an operator names it (ADR-022 § 9): its own id for it, and a
// display copy of a name. It holds nothing else.
export interface ApplicationGroupState {
  id: string;
  externalId: string;
  name: string | null;
  createdAt: Date;
  updatedAt: Date;
}
