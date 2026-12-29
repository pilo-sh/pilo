import type { ApiKey } from '../domain/api-key.js';

// Ports implemented by the infrastructure layer.

export interface ApiKeyRepository {
  insert(apiKey: ApiKey): Promise<void>;
  findById(id: string): Promise<ApiKey | null>;
  // Finds the key of any application by the hash of its secret: holding the secret is what
  // tells which application a runtime caller acts for (#324).
  findByHash(hash: string): Promise<PresentedApiKey | null>;
  list(): Promise<ApiKey[]>;
  update(apiKey: ApiKey): Promise<void>;
  // Sets lastUsedAt = now only when it is older than `staleBefore` (or never set), on the key of
  // that application.
  touchLastUsed(id: string, applicationId: string, now: Date, staleBefore: Date): Promise<void>;
}

// A key found by its secret, with the application it belongs to (#324).
export interface PresentedApiKey {
  apiKey: ApiKey;
  applicationId: string;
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

// Application data scopes (ADR-014 § 5), implemented with the data domain. Recognizing a data
// scope is grammar only and reads nothing, so authorization is decided before any collection is
// looked up; only then are the data scopes whose collection does not exist or is deprecated found.
export interface DataScopeDirectory {
  isDataScope(scope: string): boolean;
  unusable(dataScopes: readonly string[]): Promise<string[]>;
}

export type Clock = () => Date;

// The scopes a key is to hold, and what the admin credential may delegate.
export interface ScopeDelegation {
  scopes: readonly string[];
  grantableScopes: readonly string[];
  // Transitional admin secret only: every data scope is delegable.
  everyDataScope?: boolean;
}

// Use case results.

export interface CreatedApiKey {
  apiKey: ApiKey;
  // Returned once, at creation: it cannot be retrieved afterwards.
  secret: string;
}

export interface UpdatedApiKey {
  apiKey: ApiKey;
  // The scopes held before the change, for the audit.
  previousScopes: string[];
}
