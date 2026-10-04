export interface ApiKeyState {
  id: string;
  name: string;
  // Visible beginning of the secret (e.g. `sk_k3m9x2pq`), to recognize a key in a list.
  prefix: string;
  // SHA-256 of the secret: the secret itself is never stored.
  hash: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

export interface CreateApiKey {
  id: string;
  name: string;
  prefix: string;
  hash: string;
  now: Date;
}
