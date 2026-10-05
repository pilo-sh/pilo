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
}
