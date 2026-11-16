import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { ADMIN_ROLES } from '../domain/admins.constants.js';
import { ADMIN_CONSTRAINTS } from './admins.constants.js';

// Private to the admins domain. Not tenant-owned: the instance's admins stand above its
// organizations, so no organization_id / RLS policy applies (ADR-015 § 4).
export const admins = pgTable(
  'admins',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: text('role', { enum: ADMIN_ROLES }).notNull(),
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    lastSignedInAt: timestamp('last_signed_in_at', { withTimezone: true }),
  },
  (table) => [
    unique(ADMIN_CONSTRAINTS.uniqueEmail).on(table.email),
    check(ADMIN_CONSTRAINTS.lowercaseEmailCheck, sql`${table.email} = lower(${table.email})`),
    check(
      ADMIN_CONSTRAINTS.roleCheck,
      sql`${table.role} in (${sql.raw(ADMIN_ROLES.map((role) => `'${role}'`).join(', '))})`,
    ),
  ],
);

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

// Digests of the first-run setup tokens: rows exist only while the instance has no admin.
export const adminSetupTokens = pgTable('admin_setup_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});
