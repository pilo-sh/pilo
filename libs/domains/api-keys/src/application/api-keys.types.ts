import type { ApiKey } from '../domain/api-key.js';

// Ports implemented by the infrastructure layer.

export interface ApiKeyRepository {
  insert(apiKey: ApiKey): Promise<void>;
  findById(id: string): Promise<ApiKey | null>;
  findByHash(hash: string): Promise<ApiKey | null>;
  list(): Promise<ApiKey[]>;
  update(apiKey: ApiKey): Promise<void>;
  // Sets lastUsedAt = now only when it is older than `staleBefore` (or never set).
  touchLastUsed(id: string, now: Date, staleBefore: Date): Promise<void>;
}

export interface GeneratedSecret {
  secret: string;
  prefix: string;
  hash: string;
}

export interface ApiKeySecrets {
  generate(): GeneratedSecret;
  hash(secret: string): string;
}

export type Clock = () => Date;

// Use case results.

export interface CreatedApiKey {
  apiKey: ApiKey;
  // Returned once, at creation: it cannot be retrieved afterwards.
  secret: string;
}
