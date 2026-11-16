export const ADMIN_CONSTRAINTS = {
  uniqueEmail: 'admins_email_unique',
  lowercaseEmailCheck: 'admins_email_lowercase_check',
  roleCheck: 'admins_role_check',
  uniqueSessionToken: 'admin_sessions_token_hash_unique',
} as const;

// Serializes the first run across API replicas: issuing a setup token and creating the owner
// never interleave (PostgreSQL advisory lock, held by the transaction).
export const ADMIN_SETUP_LOCK = 'platform.admins.setup';
// Serializes role changes and removals: two owners demoting each other at once never leave the
// instance without one.
export const ADMIN_ROSTER_LOCK = 'platform.admins.roster';

// scrypt (RFC 7914) from node:crypto. N = 2^15 costs 32 MiB per hash: within an API replica's
// memory while still slow to brute force. The parameters are stored with each hash, so they can
// be raised later without invalidating existing passwords.
export const SCRYPT_PARAMETERS = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;
export const SCRYPT_KEY_LENGTH = 64;
export const SCRYPT_SALT_BYTES = 16;
export const SCRYPT_HASH_PREFIX = 'scrypt';
// Salt of the decoy hash computed for an unknown email: its result is never compared.
export const SCRYPT_DECOY_SALT = Buffer.alloc(SCRYPT_SALT_BYTES);

export const SECRET_TOKEN_BYTES = 32;
export const TOKEN_DIGEST_ALGORITHM = 'sha256';
// The CSRF token is an HMAC of the session token under this label.
export const CSRF_TOKEN_LABEL = 'platform.console.csrf';
