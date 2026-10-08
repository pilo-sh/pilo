import { createDatabaseConnection } from '@pilo-platform/database';
import { testDatabaseUrl } from '@pilo-platform/testing';
import { Pool, type PoolClient } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { AuditOverloadedError, AuditRecordTimeoutError } from './audit.errors.js';
import type { AuditEvent } from './audit.types.js';
import { PostgresAuditLog } from './postgres-audit-log.js';

const eventFor = (requestId: string): AuditEvent => ({
  event: 'admin.operation',
  action: 'GET /v1/admin/api-keys',
  resource: '/v1/admin/api-keys',
  result: 'success',
  status: 200,
  requestId,
  actor: { credential: 'admin_secret' },
  requiredScope: 'admin.api-keys.read',
  details: {},
});
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// Takes the pool's only connection. Opening it may exceed the short connection timeout on a loaded
// machine: retried, since only what happens once it is held is under test.
const holdTheConnection = async (pool: Pool): Promise<PoolClient> => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      // oxlint-disable-next-line no-await-in-loop
      return await pool.connect();
    } catch (error) {
      if (attempt >= 20) {
        throw error;
      }
    }
  }
};
const reader = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
const rowsLike = async (prefix: string) =>
  Number(
    (
      await reader.query<{ count: string }>(
        'select count(*) from security_audit_events where request_id like $1',
        [`${prefix}%`],
      )
    ).rows[0]?.count,
  );

// A pool of one connection, held by someone else longer than the audit waits (ADR-013 § 10).
describe('PostgresAuditLog under a saturated pool', () => {
  afterAll(() => reader.end());

  it('drops beyond its admission, gives up waiting, and never writes once released', async () => {
    const { pool, db } = createDatabaseConnection(
      { url: testDatabaseUrl(), poolMax: 1 },
      { connectionTimeoutMs: 200 },
    );
    const audit = new PostgresAuditLog(db, { timeoutMs: 200, maxInFlight: 4 });
    const held = await holdTheConnection(pool);
    const outcomes = await Promise.allSettled(
      Array.from({ length: 10 }, (_, index) => audit.record(eventFor(`saturated-${index}`))),
    );
    expect(audit.pending).toBeLessThanOrEqual(4);
    expect(outcomes.every((outcome) => outcome.status === 'rejected')).toBe(true);
    const reasons = outcomes.map((outcome) =>
      outcome.status === 'rejected' ? (outcome.reason as Error) : undefined,
    );
    // 4 admitted: they give up waiting for the connection (the pool's or the caller's bound, the
    // same here); 6 dropped at once.
    expect(reasons.filter((reason) => reason instanceof AuditOverloadedError)).toHaveLength(6);
    expect(
      reasons.filter(
        (reason) =>
          reason instanceof AuditRecordTimeoutError || /timeout/i.test(reason?.message ?? ''),
      ),
    ).toHaveLength(4);
    // The pool removed the waiting requests from its queue.
    await sleep(100);
    expect(pool.waitingCount).toBe(0);
    expect(audit.pending).toBe(0);
    held.release();
    await sleep(300);
    expect(await rowsLike('saturated-')).toBe(0);
    // Once the pool is free again, the audit records.
    await audit.record(eventFor('recovered-1'));
    expect(await rowsLike('recovered-1')).toBe(1);
    await pool.end();
  });

  it('writes nothing when a connection frees up after the caller gave up', async () => {
    // The pool would wait longer than the caller: the write gets its connection after expiring.
    const { pool, db } = createDatabaseConnection(
      { url: testDatabaseUrl(), poolMax: 1 },
      { connectionTimeoutMs: 5000 },
    );
    const audit = new PostgresAuditLog(db, { timeoutMs: 200, maxInFlight: 4 });
    const held = await holdTheConnection(pool);
    const outcomes = await Promise.allSettled(
      Array.from({ length: 3 }, (_, index) => audit.record(eventFor(`expired-${index}`))),
    );
    expect(outcomes.every((outcome) => outcome.status === 'rejected')).toBe(true);
    expect(audit.pending).toBe(3);
    held.release();
    // Each abandoned write gets the connection in turn, finds itself expired and rolls back.
    for (let attempt = 0; attempt < 50 && audit.pending > 0; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await sleep(50);
    }
    expect(audit.pending).toBe(0);
    expect(await rowsLike('expired-')).toBe(0);
    await pool.end();
  });
});
