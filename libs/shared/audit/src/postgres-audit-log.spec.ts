import type { Database } from '@pilo-platform/database';
import { describe, expect, it } from 'vitest';
import { AuditRecordTimeoutError } from './audit.errors.js';
import type { AuditEvent } from './audit.types.js';
import { PostgresAuditLog } from './postgres-audit-log.js';

const EVENT: AuditEvent = {
  event: 'admin.operation',
  action: 'GET /v1/admin/api-keys',
  resource: '/v1/admin/api-keys',
  result: 'success',
  status: 200,
  requestId: 'req_1',
  actor: { credential: 'admin_secret' },
  requiredScope: 'admin.api-keys.read',
  details: {},
};

// A database whose transactions never end (e.g. waiting for a pooled connection).
const stuck = { transaction: () => new Promise(() => undefined) } as unknown as Database;
const failing = {
  transaction: () => Promise.reject(new Error('connection refused')),
} as unknown as Database;

describe('PostgresAuditLog', () => {
  it('stops waiting for a write that does not end', async () => {
    const started = Date.now();
    await expect(new PostgresAuditLog(stuck, { timeoutMs: 50 }).record(EVENT)).rejects.toThrow(
      AuditRecordTimeoutError,
    );
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('reports a write that fails at once', async () => {
    await expect(new PostgresAuditLog(failing, { timeoutMs: 50 }).record(EVENT)).rejects.toThrow(
      'connection refused',
    );
  });
});
