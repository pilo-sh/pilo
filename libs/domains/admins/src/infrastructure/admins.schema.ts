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
import { ADMIN_CONSTRAINTS, CURRENT_ADMIN_SETTING } from './admins.constants.js';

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

// Digests of the one-time sign-in tokens the cloud operator opens for a person
// (cloud.open_session, #325): spent by the console's exchange, valid about a minute.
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
