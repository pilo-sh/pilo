import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { JOBS_TABLE, POSTGRES_IMAGE, SEEDED_TABLES } from './testing.constants.js';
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

// Empties every application table (migration bookkeeping lives in the `drizzle` schema) and
// keeps the rows seeded by migrations.
export async function truncateAllTables(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ tablename: string }>(
    `select tablename from pg_tables where schemaname = 'public'`,
  );
  const truncated = rows.filter((row) => !(row.tablename in SEEDED_TABLES));
  if (truncated.length > 0) {
    const tables = truncated.map((row) => `"public"."${row.tablename}"`).join(', ');
    await pool.query(`truncate table ${tables} restart identity cascade`);
  }
  await Promise.all(
    rows
      .filter((row) => row.tablename in SEEDED_TABLES)
      .map((row) =>
        pool.query(`delete from "public"."${row.tablename}" where ${SEEDED_TABLES[row.tablename]}`),
      ),
  );
}

// Removes every background job, so a test only sees the jobs it enqueued.
export async function clearJobs(pool: Pool): Promise<void> {
  await pool.query(`delete from ${JOBS_TABLE}`);
}

// Ends a pool and waits until every connection it held is closed. `pool.end()` alone resolves as
// soon as the pool has let go of its connections, while each is still saying goodbye to the
// server: a database dropped `with (force)` right after can find such a connection, the server
// terminates it (57P01) and the pool, which has no listener for it, raises that error outside
// any test (#409). Once a connection is closed nothing can reach it any more: a test that drops
// a database ends every pool pointing at it this way first.
export async function closePool(pool: Pool): Promise<void> {
  let open = pool.totalCount;
  const closed = new Promise<void>((resolve) => {
    if (open === 0) {
      resolve();
    }
    // Emitted once a connection the pool removed is closed.
    pool.on('remove', () => {
      open -= 1;
      if (open === 0) {
        resolve();
      }
    });
  });
  await pool.end();
  await closed;
}
