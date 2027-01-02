export const ADMIN_CONSTRAINTS = {
  uniqueEmail: 'admins_email_unique',
  uniqueExternalId: 'admins_external_id_unique',
  credentialCheck: 'admins_credential_check',
  lowercaseEmailCheck: 'admins_email_lowercase_check',
  roleCheck: 'admins_role_check',
  uniqueSessionToken: 'admin_sessions_token_hash_unique',
  membershipPrimaryKey: 'admin_memberships_pk',
  membershipAdminIndex: 'admin_memberships_admin_id_idx',
  membershipRoleCheck: 'admin_memberships_role_check',
  uniqueGroupExternalId: 'application_groups_external_id_unique',
  groupedApplicationGroupIndex: 'application_group_applications_group_id_idx',
  groupMembershipPrimaryKey: 'application_group_memberships_pk',
  groupMembershipAdminIndex: 'application_group_memberships_admin_id_idx',
  groupMembershipRoleCheck: 'application_group_memberships_role_check',
  uniqueAdminKeyHash: 'admin_api_keys_hash_unique',
  uniqueAdminKeyGrant: 'admin_api_keys_application_grant_unique',
  adminKeyApplicationIndex: 'admin_api_keys_application_id_created_at_idx',
  adminKeyCreatorIndex: 'admin_api_keys_created_by_idx',
} as const;

// The transaction setting that holds the hash of a presented secret (TENANT_SETTINGS.tokenHash).
export const PRESENTED_HASH_SETTING = 'app.token_hash';
// Admin key secrets are hashed so, like runtime keys: 200 random bits need no slow hash.
export const ADMIN_KEY_HASH_ALGORITHM = 'sha256';

// The transaction setting naming the person whose own memberships are read, across applications.
export const CURRENT_ADMIN_SETTING = 'app.admin_id';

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

// Nest injection token of the port that gives a new application its built-in roles, provided by
// an apps/api bridge to the domain that owns them.
export const APPLICATION_ROLE_SEEDER = Symbol('APPLICATION_ROLE_SEEDER');

// Nest injection token of the port that removes everything an application owns, provided by an
// apps/api bridge to the database's own purge and to the job queue.
export const APPLICATION_DATA_PURGER = Symbol('APPLICATION_DATA_PURGER');
