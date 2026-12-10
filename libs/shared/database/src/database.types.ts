import type { SQL, SQLWrapper } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool, PoolClient } from 'pg';

// Repositories build queries with their own table declarations: no global relational schema,
// so a domain never gets typed access to another domain's tables through this handle.
export type Database = NodePgDatabase;

export interface DatabaseConnection {
  pool: Pool;
  db: Database;
}

export type DatabaseTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];

// The pool or an open transaction. Work done under a lock held by a transaction reads through
// that transaction: a second pooled connection there would deadlock the pool once every
// connection waits for the lock.
export type DatabaseExecutor = Database | DatabaseTransaction;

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

// What `Pool.connect` calls back with, when given a callback (as `pool.query` does).
export type ConnectCallback = (
  error: Error | undefined,
  client: PoolClient | undefined,
  done: (release?: unknown) => void,
) => void;

// An application whose share of instance-wide work failed (forEachApplication).
export interface ApplicationFailure {
  applicationId: string;
  error: unknown;
}

// How long, and how often, a worker looks for the instance's recorded mode before giving up.
export interface InstanceModeWait {
  timeoutMs: number;
  intervalMs: number;
}

// A tenant setting the purge of an application lists values for, as a tenant context field.
export type PurgeSetting = 'organizationId' | 'accountId' | 'projectId';

// What the purge of an application reads from PostgreSQL's catalog (application-purge.ts). Type
// aliases: they are the rows of its catalog queries.
export type CatalogTable = {
  oid: number;
  name: string;
  // Schema-qualified and quoted by PostgreSQL (format('%I.%I')).
  identifier: string;
  rowSecurity: boolean;
  columns: string[];
};

export type CatalogPolicy = {
  table: number;
  name: string;
  permissive: boolean;
  command: string;
  condition: string | null;
};

export type CatalogForeignKey = {
  name: string;
  child: number;
  parent: number;
  deleteAction: string;
};

export interface ApplicationCatalog {
  tables: CatalogTable[];
  policies: CatalogPolicy[];
  foreignKeys: CatalogForeignKey[];
}

// Rows of a table whose column equals the value of a tenant setting.
export interface TenantKey {
  column: string;
  setting: PurgeSetting;
}

// How a table's policies show the rows of an application: all at once, or those whose column
// equals a tenant setting.
export interface TableReach {
  whole: boolean;
  keys: TenantKey[];
}

export interface PurgeTable {
  name: string;
  identifier: string;
  // The tenant settings that show rows of the table, one value at a time.
  keys: TenantKey[];
  // The columns of the table that name an organization, an account or a project.
  sources: TenantKey[];
}

// The application-owned tables, in layers: a table's rows are deleted once the tables of the
// earlier layers, which reference it, are empty.
export interface ApplicationPurgePlan {
  layers: PurgeTable[][];
}

// Rows deleted from each table that held some, by table name.
export type PurgedApplicationRows = Record<string, number>;

// A column a list read page by page is ordered by, and how its value is written in a page key.
export interface KeysetColumn {
  column: SQLWrapper;
  kind: 'instant' | 'day' | 'text';
}

export type KeysetDirection = 'asc' | 'desc';

export interface KeysetWindow {
  // The rows after the place asked for; absent from the start of the list.
  after: SQL | undefined;
  limit: number;
  // Rows to pass first: only for a place given as a rank.
  offset: number;
}

// The two queries of a list read page by page, written by its repository in its own scope.
export interface KeysetSource<Row> {
  // The place of the item a cursor of the API 0.4.0 names, when the list still holds it.
  locate(id: string): Promise<string | undefined>;
  rows(window: KeysetWindow): Promise<Row[]>;
}
