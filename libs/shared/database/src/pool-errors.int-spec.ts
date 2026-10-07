import { Logger } from '@nestjs/common';
import { Pool } from 'pg';
import { testDatabaseUrl } from '@pilo-platform/testing';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseConnection, isDatabaseReachable } from './database.js';

// An idle connection that the database drops (restart, network cut) must not crash the process
// (#70): node-postgres removes it from the pool, the next query opens a new one.
describe('a lost idle connection', () => {
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  afterAll(() => admin.end());

  it('is logged safely and the pool recovers', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { pool } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 1 });
    const { rows } = await pool.query<{ pid: number }>('select pg_backend_pid() as pid');
    // The connection is idle in the pool now: the server terminates it.
    await admin.query('select pg_terminate_backend($1)', [rows[0]?.pid]);
    for (let attempt = 0; attempt < 50 && warn.mock.calls.length === 0; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Idle database connection lost',
        error: expect.objectContaining({ code: '57P01', message: 'details withheld' }),
      }),
    );
    // Still alive, and serving again with a new connection.
    expect(await isDatabaseReachable(pool)).toBe(true);
    await pool.end();
    vi.restoreAllMocks();
  });

  it('still rejects explicit calls while the database is unreachable', async () => {
    const { pool } = createDatabaseConnection({
      url: 'postgres://nobody:nothing@127.0.0.1:1/none',
      poolMax: 1,
    });
    await expect(pool.query('select 1')).rejects.toThrow();
    expect(await isDatabaseReachable(pool, 500)).toBe(false);
    await pool.end();
  });
});
