import { sql } from 'drizzle-orm';
import { Logger } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { safeError } from '@pilo/redaction';
import { Pool, type PoolClient, type PoolConfig } from 'pg';
import { scopedApplicationId } from './application-scope.js';
import type { DatabaseConfig } from '@pilo/config';
import {
  CROSS_TENANT_ON,
  DATABASE_LOGGER_CONTEXT,
  PG_FOREIGN_KEY_VIOLATION,
  PG_UNIQUE_VIOLATION,
  READINESS_TIMEOUT_MS,
  TENANT_SETTINGS,
  UNSCOPED,
} from './database.constants.js';
import type {
  ConnectCallback,
  Database,
  DatabaseConnection,
  DatabaseTransaction,
  TenantContext,
} from './database.types.js';

// Sets the application of the current scope on every connection it hands out, before any query
// runs on it, including the queries the pool runs itself (`pool.query`). The setting is the
// session's, so it holds for each query and transaction of that use; a connection that already
// holds the right application is handed out as is. Without a scope it is emptied, whatever the
// database's own setting: a connection never keeps the application of its previous user, and
// current_application_id() is then null, so that work outside any application reads and writes
// nothing (#324).
class ApplicationScopedPool extends Pool {
  private readonly applied = new WeakMap<PoolClient, string>();

  constructor(
    config: PoolConfig,
    private readonly outsideAnyApplication: string,
  ) {
    super(config);
  }

  override connect(): Promise<PoolClient>;
  override connect(callback: ConnectCallback): void;
  override connect(callback?: ConnectCallback): Promise<PoolClient> | void {
    // Read now: the scope is the caller's, not the one the pool resolves the connection in.
    const applicationId = scopedApplicationId() ?? this.outsideAnyApplication;
    const scoped = super.connect().then((client) => this.scope(client, applicationId));
    if (!callback) {
      return scoped;
    }
    scoped.then(
      (client) => callback(undefined, client, (release) => client.release(release as Error)),
      (error: unknown) => callback(error as Error, undefined, () => undefined),
    );
  }

  private async scope(client: PoolClient, applicationId: string): Promise<PoolClient> {
    if (this.applied.get(client) === applicationId) {
      return client;
    }
    try {
      await client.query('select set_config($1, $2, false)', [
        TENANT_SETTINGS.applicationId,
        applicationId,
      ]);
    } catch (error) {
      this.applied.delete(client);
      client.release(error as Error);
      throw error;
    }
    this.applied.set(client, applicationId);
    return client;
  }
}

// `outsideAnyApplication` is for tests of repositories only, which call them outside any
// application: the API and the worker never pass it, so that their work outside any application
// reads and writes nothing (#324).
// `connectionTimeoutMs` bounds the wait for a pooled connection: a request still waiting then is
// removed from the pool's queue and fails (no bound by default).
export function createDatabaseConnection(
  config: DatabaseConfig,
  options: { connectionTimeoutMs?: number; outsideAnyApplication?: string } = {},
): DatabaseConnection {
  const pool = new ApplicationScopedPool(
    {
      connectionString: config.url,
      max: config.poolMax,
      ...(options.connectionTimeoutMs
        ? { connectionTimeoutMillis: options.connectionTimeoutMs }
        : {}),
    },
    options.outsideAnyApplication ?? UNSCOPED,
  );
  // An idle connection that fails (database restarted, network cut) is removed from the pool by
  // node-postgres; without a listener the error would crash the process and print raw (#70).
  // Queries still fail and reject as usual, and readiness still reports the database unreachable.
  const logger = new Logger(DATABASE_LOGGER_CONTEXT);
  pool.on('error', (error) => {
    logger.warn({ message: 'Idle database connection lost', error: safeError(error) });
  });
  return { pool, db: drizzle({ client: pool }) };
}

export async function isDatabaseReachable(
  pool: Pool,
  timeoutMs = READINESS_TIMEOUT_MS,
): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  const query = pool.query('select 1').then(
    () => true,
    () => false,
  );
  try {
    return await Promise.race([query, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Drizzle wraps driver errors: the PostgreSQL error is either the error itself or its cause.
function violatedConstraint(error: unknown, code: string): string | undefined {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    const candidate = current as Error & { code?: unknown; constraint?: unknown };
    if (candidate.code === code) {
      return typeof candidate.constraint === 'string' ? candidate.constraint : '';
    }
  }
  return undefined;
}

export function uniqueViolationConstraint(error: unknown): string | undefined {
  return violatedConstraint(error, PG_UNIQUE_VIOLATION);
}

export function foreignKeyViolationConstraint(error: unknown): string | undefined {
  return violatedConstraint(error, PG_FOREIGN_KEY_VIOLATION);
}

// Runs tenant-aware queries in a transaction whose settings scope the row level security
// policies (docs/ARCHITECTURE.md → Multi-tenancy). Settings are local to the transaction, so
// they never leak to the next user of the pooled connection.
export function withTenantContext<T>(
  db: Database,
  context: TenantContext,
  work: (tx: DatabaseTransaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await setTenantContext(tx, context);
    return work(tx);
  });
}

// Replaces the tenant context within a transaction, e.g. once a token proved access to an
// organization's row.
export async function setTenantContext(
  tx: DatabaseTransaction,
  context: TenantContext,
): Promise<void> {
  await tx.execute(
    sql`select set_config(${TENANT_SETTINGS.organizationId}, ${context.organizationId ?? ''}, true), set_config(${TENANT_SETTINGS.accountId}, ${context.accountId ?? ''}, true), set_config(${TENANT_SETTINGS.accountEmail}, ${context.accountEmail ?? ''}, true), set_config(${TENANT_SETTINGS.tokenHash}, ${context.tokenHash ?? ''}, true), set_config(${TENANT_SETTINGS.projectId}, ${context.projectId ?? ''}, true), set_config(${TENANT_SETTINGS.crossTenant}, ${context.crossTenant ? CROSS_TENANT_ON : ''}, true)`,
  );
}
