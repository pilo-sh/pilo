import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import type { OAuthProviderOptions } from '../domain/identity.types.js';
import {
  IDENTITY_CONSTRAINTS,
  IDENTITY_SETTINGS_ROW_ID,
  PRESENTED_AVATAR_SETTING,
  STORED_AVATAR_CONTENT_TYPES,
} from './identity.constants.js';

// Tables of the authentication provider (Better Auth, ADR-003). The JS keys are the field
// names Better Auth expects; the SQL columns use Pilo's vocabulary. Private to identity.

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

export const authUsers = pgTable(
  'auth_users',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    email: text('email').notNull(),
    emailVerified: boolean('email_verified').notNull(),
    // The address a pending email change asks for (#404); the account signs in with `email`.
    pendingEmail: text('pending_email'),
    name: text('first_name').notNull(),
    image: text('avatar_url'),
    locale: text('locale').notNull(),
    access: text('access').notNull(),
    // Set by the session and user hooks (better-auth.ts), for the admin's accounts list (#216).
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    lastSignedInAt: timestamp('last_signed_in_at', { withTimezone: true }),
    // Suspended by an admin: no sign-in until reinstated (#216).
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(IDENTITY_CONSTRAINTS.uniqueEmail).on(table.applicationId, table.email),
    // The rows of the current application only (#324).
    pgPolicy('auth_users_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });
const contentTypes = sql.raw(STORED_AVATAR_CONTENT_TYPES.map((type) => `'${type}'`).join(', '));

// Uploaded avatars (ADR-027): one per account, its metadata already removed, deleted with the
// account. Application-owned; the public route reads one by its random id, whatever its
// application, through the presented policy below (read only).
export const accountAvatars = pgTable(
  'account_avatars',
  {
    accountId: text('account_id').primaryKey(),
    applicationId: applicationId(),
    id: text('id').notNull(),
    contentType: text('content_type').notNull(),
    bytes: bytea('bytes').notNull(),
    digest: text('digest').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(IDENTITY_CONSTRAINTS.uniqueAvatarId).on(table.id),
    check(
      IDENTITY_CONSTRAINTS.avatarContentTypeCheck,
      sql`${table.contentType} in (${contentTypes})`,
    ),
    foreignKey({
      name: IDENTITY_CONSTRAINTS.avatarAccountForeignKey,
      columns: [table.accountId],
      foreignColumns: [authUsers.id],
    }).onDelete('cascade'),
    // The rows of the current application only (#324).
    pgPolicy('account_avatars_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
    // The avatar a public request names by its id, whatever its application: an image tag sends
    // no credential (ADR-027 § 2). Read only.
    pgPolicy('account_avatars_presented', {
      for: 'select',
      using: sql`${table.id} = ${sql.raw(`current_setting('${PRESENTED_AVATAR_SETTING}', true)`)}`,
    }),
  ],
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    token: text('token').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    // How the session was opened (ADR-028 § 3), written by Pilo when it is born. Null on a
    // session of an earlier release: unknown, never taken for a second step.
    authenticatedAt: timestamp('authenticated_at', { withTimezone: true }),
    // RFC 8176 values, space separated: pwd, otp, hwk, fed, and rec for a recovery code.
    authenticationMethods: text('authentication_methods'),
    twoFactorAt: timestamp('two_factor_at', { withTimezone: true }),
  },
  (table) => [
    unique(IDENTITY_CONSTRAINTS.uniqueSessionToken).on(table.token),
    index(IDENTITY_CONSTRAINTS.sessionsUserIndex).on(table.userId),
    // The rows of the current application only (#324).
    pgPolicy('auth_sessions_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Credentials of an account: its password, or an OAuth provider link.
export const authAccounts = pgTable(
  'auth_accounts',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    // The address the provider gave for this identity (#424), written by the account hooks
    // (better-auth.ts); null for a password, and for an identity linked before it was kept.
    providerEmail: text('provider_email'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index(IDENTITY_CONSTRAINTS.accountsUserIndex).on(table.userId),
    index(IDENTITY_CONSTRAINTS.accountsProviderIndex).on(table.providerId, table.accountId),
    // The rows of the current application only (#324).
    pgPolicy('auth_accounts_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Verification codes (stored hashed by Better Auth).
export const authVerifications = pgTable(
  'auth_verifications',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index(IDENTITY_CONSTRAINTS.verificationsIdentifierIndex).on(table.identifier),
    // The rows of the current application only (#324).
    pgPolicy('auth_verifications_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Two-factor authentication of an account (#432): one row per account, pending until a first code
// is proven (`enabled_at` null). The TOTP secret is encrypted by the application layer
// (SecretCipher, ENCRYPTION_KEY); recovery codes are kept as keyed hashes only.
export const authTwoFactors = pgTable(
  'auth_two_factors',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    applicationId: applicationId(),
    encryptedSecret: text('secret_encrypted').notNull(),
    enabledAt: timestamp('enabled_at', { withTimezone: true }),
    // The last time step a code was accepted for: a code is never accepted twice.
    lastUsedStep: bigint('last_used_step', { mode: 'number' }),
    recoveryCodeHashes: text('recovery_code_hashes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // The rows of the current application only (#324).
    pgPolicy('auth_two_factors_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Sign-ins whose first step was passed and that wait for their second one (#432). The pending
// token is stored as its digest, like a session token; a row lives 5 minutes and 5 wrong codes.
export const authTwoFactorChallenges = pgTable(
  'auth_two_factor_challenges',
  {
    tokenHash: text('token_hash').primaryKey(),
    applicationId: applicationId(),
    userId: text('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    // How the first step was passed: `password`, `oauth:<provider>`, `password-reset`…
    firstStep: text('first_step').notNull(),
    failures: integer('failures').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index(IDENTITY_CONSTRAINTS.twoFactorChallengesUserIndex).on(table.userId),
    // The rows of the current application only (#324).
    pgPolicy('auth_two_factor_challenges_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Consecutive failures per scope and subject (hashed email), shared by every API replica.
export const authenticationAttempts = pgTable(
  'authentication_attempts',
  {
    scope: text('scope').notNull(),
    applicationId: applicationId(),
    subjectHash: text('subject_hash').notNull(),
    failures: integer('failures').notNull(),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: IDENTITY_CONSTRAINTS.attemptsPrimaryKey,
      columns: [table.applicationId, table.scope, table.subjectHash],
    }),
    // The rows of the current application only (#324).
    pgPolicy('authentication_attempts_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const identitySettings = pgTable(
  'identity_settings',
  {
    id: smallint('id').notNull().default(IDENTITY_SETTINGS_ROW_ID),
    applicationId: applicationId(),
    signUpAccess: text('sign_up_access').notNull(),
    passwordResetUrlTemplate: text('password_reset_url_template'),
    // Session lifetimes (ADR-028 § 5): a session ends after this many days unused, and after
    // this many days whatever, if set.
    sessionIdleDays: smallint('session_idle_days').notNull().default(30),
    sessionMaxDays: smallint('session_max_days'),
    // How often use pushes a session's end further (its last activity is known to this much).
    sessionExtendAfterHours: smallint('session_extend_after_hours').notNull().default(24),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One row per application (#324).
    primaryKey({ name: 'identity_settings_pk', columns: [table.applicationId, table.id] }),
    check(
      IDENTITY_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(IDENTITY_SETTINGS_ROW_ID))}`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('identity_settings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// OAuth clients the instance registered at providers. Secrets (client secret, Apple private
// key) are encrypted by the application layer before they reach this table.
export const oauthProviders = pgTable(
  'oauth_providers',
  {
    provider: text('provider').notNull(),
    applicationId: applicationId(),
    type: text('type').notNull(),
    displayName: text('display_name').notNull(),
    clientId: text('client_id').notNull(),
    encryptedClientSecret: text('client_secret_encrypted'),
    encryptedPrivateKey: text('private_key_encrypted'),
    redirectUri: text('redirect_uri').notNull(),
    enabled: boolean('enabled').notNull(),
    // Non-secret options of the type (tenantId, issuer, discoveryUrl, scopes, teamId, keyId).
    options: jsonb('options').$type<OAuthProviderOptions>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // Within each application (#324).
    primaryKey({ name: 'oauth_providers_pk', columns: [table.applicationId, table.provider] }),
    // The rows of the current application only (#324).
    pgPolicy('oauth_providers_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);
