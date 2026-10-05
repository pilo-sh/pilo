import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';

// Repositories build queries with their own table declarations: no global relational schema,
// so a domain never gets typed access to another domain's tables through this handle.
export type Database = NodePgDatabase;

export interface DatabaseConnection {
  pool: Pool;
  db: Database;
}

export type DatabaseTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];

// Who a tenant-aware query runs for: the row level security policies only expose the rows
// of this organization and/or this account.
export interface TenantContext {
  organizationId?: string;
  accountId?: string;
  // The account's email address, e.g. to reach invitations sent to it.
  accountEmail?: string;
  // Hash of a secret link token proving access to one row (e.g. an invitation).
  tokenHash?: string;
  // A project the use case reads by id before checking the person's rights on it.
  projectId?: string;
  // Explicit admin operation across organizations (docs/SECURITY.md → Cross-tenant
  // operations); only tables whose policy allows it are reached.
  crossTenant?: boolean;
}
