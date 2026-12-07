import { sql } from 'drizzle-orm';
import { pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { API_KEY_CONSTRAINTS } from './api-keys.constants.js';

// The application a row belongs to (#324): by default the transaction's, the default application
// when none is set (current_application_id(), created by the shared migrations).
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Private to the api-keys domain. Instance-level credentials: not tenant-owned.
export const apiKeys = pgTable(
  'api_keys',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    name: text('name').notNull(),
    prefix: text('prefix').notNull(),
    hash: text('hash').notNull(),
    // The only authority of the key: no default, every key names its scopes (ADR-013 § 8).
    scopes: text('scopes').array().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [unique(API_KEY_CONSTRAINTS.uniqueHash).on(table.hash)],
);
