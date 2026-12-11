import type { ApiKeyExpiry } from '../api-keys/api-keys.types';

// Whether the API takes an admin key now: creator_removed, its creator holds no role in the
// application any more (ADR-024).
export type AdminKeyStatus = 'active' | 'expired' | 'revoked' | 'creator_removed';

// An admin API key as GET /v1/admin/admin-keys lists it: never its secret.
export interface AdminKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  // Its scopes its creator's role allows now: what the key may use.
  usableScopes: string[];
  status: AdminKeyStatus;
  createdBy: { id: string; email: string; name: string | null } | null;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

// The answer to its creation: the only time the full key is given.
export interface CreatedAdminKey extends AdminKey {
  secret: string;
}

export interface CreateAdminKeyInput {
  name: string;
  scopes: string[];
  expiresAt?: string;
}

// An area's scopes a key may hold: read, and write when there is one a key may hold.
export interface AdminScopeArea {
  id: string;
  read: string;
  write?: string;
}

// What an area gives the key: nothing, reading, or reading and writing.
export type AdminScopeLevel = 'none' | 'read' | 'write';

export interface AdminKeyForm {
  name: string;
  levels: Record<string, AdminScopeLevel>;
  expiry: ApiKeyExpiry;
  date: string;
}
