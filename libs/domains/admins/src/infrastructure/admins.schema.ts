import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { ADMIN_ROLES } from '../domain/admins.constants.js';
import type { AdminKeyOrigin } from '../domain/admins.types.js';
import {
  ADMIN_CONSTRAINTS,
  CURRENT_ADMIN_SETTING,
  PRESENTED_HASH_SETTING,
} from './admins.constants.js';

// Private to the admins domain. Not tenant-owned: the instance's admins stand above its
// organizations, so no organization_id / RLS policy applies (ADR-015 § 4).
export const admins = pgTable(
  'admins',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: text('role', { enum: ADMIN_ROLES }).notNull(),
    // None for an admin the cloud operator manages, known by its id (#325).
    passwordHash: text('password_hash'),
    externalId: text('external_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    lastSignedInAt: timestamp('last_signed_in_at', { withTimezone: true }),
  },
  (table) => [
    // Among admins who sign in with a password. One the cloud operator manages is known by its
    // external id: its email is a display copy, and may be anyone's (ADR-022 § 4).
    uniqueIndex(ADMIN_CONSTRAINTS.uniqueEmail)
      .on(table.email)
      .where(sql`${table.externalId} is null`),
    unique(ADMIN_CONSTRAINTS.uniqueExternalId).on(table.externalId),
    check(
      ADMIN_CONSTRAINTS.credentialCheck,
      sql`${table.passwordHash} is not null or ${table.externalId} is not null`,
    ),
    check(ADMIN_CONSTRAINTS.lowercaseEmailCheck, sql`${table.email} = lower(${table.email})`),
    check(
      ADMIN_CONSTRAINTS.roleCheck,
      sql`${table.role} in (${sql.raw(ADMIN_ROLES.map((role) => `'${role}'`).join(', '))})`,
    ),
  ],
);

// The applications a person administers, with their role in each (#326). One admin, several
// applications; the row of an application is visible to that application, and a person's own rows
// to that person, whatever the application, so that the console lists their applications.
export const adminMemberships = pgTable(
  'admin_memberships',
  {
    applicationId: text('application_id')
      .notNull()
      .default(sql`current_application_id()`),
    adminId: text('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ADMIN_ROLES }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: ADMIN_CONSTRAINTS.membershipPrimaryKey,
      columns: [table.applicationId, table.adminId],
    }),
    index(ADMIN_CONSTRAINTS.membershipAdminIndex).on(table.adminId),
    check(
      ADMIN_CONSTRAINTS.membershipRoleCheck,
      sql`${table.role} in (${sql.raw(ADMIN_ROLES.map((role) => `'${role}'`).join(', '))})`,
    ),
    pgPolicy('admin_memberships_application', {
      for: 'all',
      using: sql`${table.applicationId} = current_application_id()`,
      withCheck: sql`${table.applicationId} = current_application_id()`,
    }),
    // A person's own memberships, whatever the application: read only.
    pgPolicy('admin_memberships_own', {
      for: 'select',
      using: sql`${table.adminId} = ${sql.raw(`current_setting('${CURRENT_ADMIN_SETTING}', true)`)}`,
    }),
  ],
);

// The current application's memberships, said in the query as well as by row level security.
export const inCurrentApplication = sql`${adminMemberships.applicationId} = current_application_id()`;

// Groups of applications an operator manages (ADR-022 § 9): named by the operator's own id, with
// a display copy of a name and nothing else. Instance-level like the applications and the admins:
// they belong to no application, so no `application_id` and no row level security policy.
export const applicationGroups = pgTable(
  'application_groups',
  {
    id: text('id').primaryKey(),
    externalId: text('external_id').notNull(),
    name: text('name'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [unique(ADMIN_CONSTRAINTS.uniqueGroupExternalId).on(table.externalId)],
);

// The group an application belongs to: one at most (the primary key). What the operator says of
// the application, not a row the application owns: the column is not named `application_id`, so
// neither the application's row level security nor its purge applies, and the row is removed with
// the application by the roster. A group that holds applications is never deleted.
export const applicationGroupApplications = pgTable(
  'application_group_applications',
  {
    groupedApplicationId: text('grouped_application_id').primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => applicationGroups.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [index(ADMIN_CONSTRAINTS.groupedApplicationGroupIndex).on(table.groupId)],
);

// A person's role in a group: their role in every application of the group, present and future.
// The only source of the roles of a grouped application (ADR-022 § 9): nothing copies it into
// admin_memberships.
export const applicationGroupMemberships = pgTable(
  'application_group_memberships',
  {
    groupId: text('group_id')
      .notNull()
      .references(() => applicationGroups.id, { onDelete: 'cascade' }),
    adminId: text('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ADMIN_ROLES }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: ADMIN_CONSTRAINTS.groupMembershipPrimaryKey,
      columns: [table.groupId, table.adminId],
    }),
    index(ADMIN_CONSTRAINTS.groupMembershipAdminIndex).on(table.adminId),
    check(
      ADMIN_CONSTRAINTS.groupMembershipRoleCheck,
      sql`${table.role} in (${sql.raw(ADMIN_ROLES.map((role) => `'${role}'`).join(', '))})`,
    ),
  ],
);

// The row saying which group the current application belongs to, if any.
export const inCurrentApplicationGroup = sql`${applicationGroupApplications.groupedApplicationId} = current_application_id()`;

// Console sessions, found by the digest of their token (ADR-013 § 9).
export const adminSessions = pgTable(
  'admin_sessions',
  {
    id: text('id').primaryKey(),
    adminId: text('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(ADMIN_CONSTRAINTS.uniqueSessionToken).on(table.tokenHash),
    index('admin_sessions_admin_id_idx').on(table.adminId),
  ],
);

// Digests of the one-time sign-in tokens an operator opens for a person through the operator API
// (ADR-022 § 4): spent by the console's exchange, valid a minute.
export const adminSignInTokens = pgTable(
  'admin_sign_in_tokens',
  {
    tokenHash: text('token_hash').primaryKey(),
    adminId: text('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('admin_sign_in_tokens_admin_id_idx').on(table.adminId)],
);

// Digests of the first-run setup tokens: rows exist only while the instance has no admin.
export const adminSetupTokens = pgTable('admin_setup_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});

// The application's admin API keys (ADR-024): application-owned like a runtime API key, with the
// same two policies. The admin who created a key bounds it at each request; once that person is
// removed from the instance the key names nobody and is refused, but stays listed for the audit.
export const adminApiKeys = pgTable(
  'admin_api_keys',
  {
    id: text('id').primaryKey(),
    applicationId: text('application_id')
      .notNull()
      .default(sql`current_application_id()`),
    name: text('name').notNull(),
    prefix: text('prefix').notNull(),
    hash: text('hash').notNull(),
    // The only authority of the key, narrowed by its creator's role at each request: no default.
    scopes: text('scopes').array().notNull(),
    createdBy: text('created_by').references(() => admins.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    // Who made it (ADR-030): 'console', or 'operator' for a principal; older keys are the
    // console's.
    origin: text('origin').$type<AdminKeyOrigin>().notNull().default('console'),
    // The operator's identifier of the authorization it was made for; null in the console.
    grantId: text('grant_id'),
  },
  (table) => [
    unique(ADMIN_CONSTRAINTS.uniqueAdminKeyHash).on(table.hash),
    // One key per authorization in an application: the operator's grant is spent once.
    unique(ADMIN_CONSTRAINTS.uniqueAdminKeyGrant).on(table.applicationId, table.grantId),
    index(ADMIN_CONSTRAINTS.adminKeyApplicationIndex).on(table.applicationId, table.createdAt),
    index(ADMIN_CONSTRAINTS.adminKeyCreatorIndex).on(table.createdBy),
    // The rows of the current application only.
    pgPolicy('admin_api_keys_application', {
      for: 'all',
      using: sql`${table.applicationId} = current_application_id()`,
      withCheck: sql`${table.applicationId} = current_application_id()`,
    }),
    // The key whose secret a request presents, found by the hash of that secret whatever its
    // application: holding the secret is what names the application. Read only.
    pgPolicy('admin_api_keys_presented', {
      for: 'select',
      using: sql`${table.hash} = ${sql.raw(`current_setting('${PRESENTED_HASH_SETTING}', true)`)}`,
    }),
  ],
);
