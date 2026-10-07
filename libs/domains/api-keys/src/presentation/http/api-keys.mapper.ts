import type { ApiKey } from '../../domain/api-key.js';
import type { ApiKeyResponse } from './api-keys.types.js';

// Never exposes the hash.
export function toApiKeyResponse(apiKey: ApiKey): ApiKeyResponse {
  const { id, name, prefix, scopes, allScopes, createdAt, expiresAt, lastUsedAt, revokedAt } =
    apiKey.toState();
  return {
    id,
    name,
    prefix,
    scopes,
    allScopes,
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt?.toISOString() ?? null,
    lastUsedAt: lastUsedAt?.toISOString() ?? null,
    revokedAt: revokedAt?.toISOString() ?? null,
  };
}
