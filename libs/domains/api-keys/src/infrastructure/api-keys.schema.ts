import { sql } from 'drizzle-orm';
import { boolean, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { API_KEY_CONSTRAINTS } from './api-keys.constants.js';

// Private to the api-keys domain. Instance-level credentials: not tenant-owned.
export const apiKeys = pgTable(
  'api_keys',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    prefix: text('prefix').notNull(),
    hash: text('hash').notNull(),
    scopes: text('scopes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // True by default: keys created before scopes, or by a release that does not know them (a
    // rollback), keep holding every runtime scope. New keys always set it to false.
    allScopes: boolean('all_scopes').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [unique(API_KEY_CONSTRAINTS.uniqueHash).on(table.hash)],
);
