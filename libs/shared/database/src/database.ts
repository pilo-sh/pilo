import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { DatabaseConfig } from '@pilo-platform/config';
import { PG_UNIQUE_VIOLATION, READINESS_TIMEOUT_MS } from './database.constants.js';
import type { DatabaseConnection } from './database.types.js';

export function createDatabaseConnection(config: DatabaseConfig): DatabaseConnection {
  const pool = new Pool({ connectionString: config.url, max: config.poolMax });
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
export function uniqueViolationConstraint(error: unknown): string | undefined {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    const candidate = current as Error & { code?: unknown; constraint?: unknown };
    if (candidate.code === PG_UNIQUE_VIOLATION) {
      return typeof candidate.constraint === 'string' ? candidate.constraint : '';
    }
  }
  return undefined;
}
