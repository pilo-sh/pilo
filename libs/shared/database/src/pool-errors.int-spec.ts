import { Logger } from '@nestjs/common';
import { Pool } from 'pg';
import { closePool, testDatabaseUrl } from '@pilo/testing';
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

// A test that drops its own database `with (force)` closes every pool pointing at it first
// (#409): `pool.end()` resolves while its connections are still closing, and one the server then
// terminates raises 57P01 on a pool nobody listens to, outside any test.
describe('a pool closed before its database is dropped', () => {
  const NAME = 'closed_pool_test';
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  const url = new URL(testDatabaseUrl());
  url.pathname = `/${NAME}`;

  afterAll(async () => {
    await admin.query(`drop database if exists ${NAME} with (force)`);
    await admin.end();
  });

  it('has no connection left on the server, so the drop terminates none', async () => {
    const errors: unknown[] = [];
    for (let attempt = 0; attempt < 20; attempt += 1) {
      /* oxlint-disable no-await-in-loop */
      await admin.query(`create database ${NAME}`);
      const pool = new Pool({ connectionString: url.toString(), max: 3 });
      pool.on('error', (error) => errors.push(error));
      // Three connections at once, then idle in the pool.
      await Promise.all([1, 2, 3].map(() => pool.query('select pg_sleep(0.01)')));
      expect(pool.totalCount).toBe(3);
      await closePool(pool);
      const { rows } = await admin.query(
        `select pid from pg_stat_activity where datname = $1 and backend_type = 'client backend'`,
        [NAME],
      );
      expect(rows).toEqual([]);
      await admin.query(`drop database ${NAME} with (force)`);
      /* oxlint-enable no-await-in-loop */
    }
    expect(errors).toEqual([]);
  });

  it('closes a pool that never connected', async () => {
    await closePool(new Pool({ connectionString: url.toString(), max: 1 }));
  });
});
