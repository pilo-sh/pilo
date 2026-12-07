export const API_KEY_CONSTRAINTS = {
  uniqueHash: 'api_keys_hash_unique',
} as const;

export const API_KEY_HASH_ALGORITHM = 'sha256';

// The transaction setting that holds the hash of a presented secret (TENANT_SETTINGS.tokenHash).
export const PRESENTED_HASH_SETTING = 'app.token_hash';
