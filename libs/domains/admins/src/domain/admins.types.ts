import type { ADMIN_KEY_ORIGINS, ADMIN_ROLES } from './admins.constants.js';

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

// An admin API key (ADR-024): a bearer credential of the admin API for one application, created
// by one of its admins. The application stays in persistence, like a runtime key's.
export interface AdminKeyState {
  id: string;
  name: string;
  // Visible beginning of the secret (e.g. `pak_k3m9x2pq`), to recognize a key in a list.
  prefix: string;
  // SHA-256 of the secret: the secret itself is never stored.
  hash: string;
  // The admin scopes it was created with; what it may use is narrowed, at each request, by its
  // creator's role then.
  scopes: string[];
  // The admin who created it: their role in the application bounds the key at each request. None
  // once that person is removed from the instance: the key is then refused.
  createdBy: string | null;
  createdAt: Date;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  // Who made it (ADR-030): an admin in the console, or the operator for a principal.
  origin: AdminKeyOrigin;
  // The operator's identifier of the authorization it was made for, unique in the application;
  // null for a key made in the console.
  grantId: string | null;
}

export type AdminKeyOrigin = (typeof ADMIN_KEY_ORIGINS)[number];

export interface CreateAdminKeyState {
  id: string;
  name: string;
  prefix: string;
  hash: string;
  scopes: readonly string[];
  createdBy: string;
  expiresAt?: Date | null;
  // Absent: made in the console.
  grant?: AdminKeyGrant | null;
  now: Date;
}

// A key the operator made for one authorization of a principal (ADR-030 § 3).
export interface AdminKeyGrant {
  grantId: string;
}
