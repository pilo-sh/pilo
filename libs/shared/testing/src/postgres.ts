import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { POSTGRES_IMAGE } from './testing.constants.js';
import type { TestPostgres } from './testing.types.js';

// Real, disposable PostgreSQL for integration tests (docs/TESTING.md): never a Drizzle mock.
export async function startTestPostgres(): Promise<TestPostgres> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  return {
    url: container.getConnectionUri(),
    stop: async () => {
      await container.stop();
    },
  };
}

// Empties every application table (migration bookkeeping lives in the `drizzle` schema).
export async function truncateAllTables(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ tablename: string }>(
    `select tablename from pg_tables where schemaname = 'public'`,
  );
  if (rows.length === 0) {
    return;
  }
  const tables = rows.map((row) => `"public"."${row.tablename}"`).join(', ');
  await pool.query(`truncate table ${tables} restart identity cascade`);
}
