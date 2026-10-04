import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';

// Repositories build queries with their own table declarations: no global relational schema,
// so a domain never gets typed access to another domain's tables through this handle.
export type Database = NodePgDatabase;

export interface DatabaseConnection {
  pool: Pool;
  db: Database;
}
