export interface ApiKeyState {
  id: string;
  name: string;
  // Visible beginning of the secret (e.g. `sk_k3m9x2pq`), to recognize a key in a list.
  prefix: string;
  // SHA-256 of the secret: the secret itself is never stored.
  hash: string;
  // The runtime scopes the key holds (ADR-013 § 8).
  scopes: string[];
  createdAt: Date;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

export interface CreateApiKey {
  id: string;
  name: string;
  prefix: string;
  hash: string;
  scopes: readonly string[];
  expiresAt?: Date | null;
  now: Date;
}

// What an admin may change on a key: anything absent stays.
export interface ApiKeyChange {
  name?: string;
  scopes?: readonly string[];
}
