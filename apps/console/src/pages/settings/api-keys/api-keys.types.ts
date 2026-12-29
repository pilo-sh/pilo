// An API key as GET /v1/admin/api-keys lists it: never its secret, only its visible beginning.
export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

// The answer to its creation: the only time the full key is given.
export interface CreatedApiKey extends ApiKey {
  secret: string;
}

export interface CreateApiKeyInput {
  name: string;
  scopes: string[];
  expiresAt?: string;
}

// PATCH /v1/admin/api-keys/{id}: what changes, at least one. The scopes replace the whole list.
export interface UpdateApiKeyInput {
  id: string;
  name?: string;
  scopes?: string[];
}

// Whether the API still accepts a key.
export type ApiKeyState = 'active' | 'expired' | 'revoked';

// When a new key expires: never, after a number of days, or on a chosen date.
export type ApiKeyExpiry = 'never' | '30' | '90' | '365' | 'date';

// The runtime scopes of one area, in the design's order.
export interface ApiKeyScopeGroup {
  id: string;
  scopes: readonly string[];
}

// The create sheet's fields, as typed.
export interface ApiKeyForm {
  name: string;
  scopes: string[];
  expiry: ApiKeyExpiry;
  date: string;
}
