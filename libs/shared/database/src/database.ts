import { sql } from 'drizzle-orm';
import { Logger } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { safeError } from '@pilo-platform/redaction';
import { Pool } from 'pg';
import type { DatabaseConfig } from '@pilo-platform/config';
import {
  CROSS_TENANT_ON,
  DATABASE_LOGGER_CONTEXT,
  PG_FOREIGN_KEY_VIOLATION,
  PG_UNIQUE_VIOLATION,
  READINESS_TIMEOUT_MS,
  TENANT_SETTINGS,
} from './database.constants.js';
import type {
  Database,
  DatabaseConnection,
  DatabaseTransaction,
  TenantContext,
} from './database.types.js';

// `connectionTimeoutMs` bounds the wait for a pooled connection: a request still waiting then is
// removed from the pool's queue and fails (no bound by default).
export function createDatabaseConnection(
  config: DatabaseConfig,
  options: { connectionTimeoutMs?: number } = {},
): DatabaseConnection {
  const pool = new Pool({
    connectionString: config.url,
    max: config.poolMax,
    ...(options.connectionTimeoutMs
      ? { connectionTimeoutMillis: options.connectionTimeoutMs }
      : {}),
  });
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
