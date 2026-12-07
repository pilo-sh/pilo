import { sql } from 'drizzle-orm';
import { type AnyPgColumn, pgPolicy, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { API_KEY_CONSTRAINTS, PRESENTED_HASH_SETTING } from './api-keys.constants.js';

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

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
  (table) => [
    unique(API_KEY_CONSTRAINTS.uniqueHash).on(table.hash),
    // The rows of the current application only (#324).
    pgPolicy('api_keys_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
    // A runtime caller's key, found by the hash of the secret it presents, whatever its
    // application: holding the secret is what names the application (#324). Read only.
    pgPolicy('api_keys_presented', {
      for: 'select',
      using: sql`${table.hash} = ${sql.raw(`current_setting('${PRESENTED_HASH_SETTING}', true)`)}`,
    }),
  ],
);
