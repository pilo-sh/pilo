import type { Request, Response } from 'express';
import type { AuditLog } from '@pilo-platform/audit';
import type { RateLimiter } from '@pilo-platform/rate-limit';
import { describe, expect, it, vi } from 'vitest';
import { AUTHENTICATION_FAILURES_MAX_IN_FLIGHT } from './api.constants.js';
import { AuthenticationFailures } from './authentication-failures.js';

const request = { method: 'GET', path: '/v1/me', ip: '203.0.113.1', header: () => undefined };
const response = { locals: {}, statusCode: 401 };

describe('AuthenticationFailures (ADR-013 § 10)', () => {
  it('never admits more failures being counted than its bound, even while counting hangs', async () => {
    // Counting that never ends (e.g. waiting for a database connection).
    const consume = vi.fn(() => new Promise<void>(() => undefined));
    const failures = new AuthenticationFailures(
      { consume } as RateLimiter,
      { record: vi.fn() } as unknown as AuditLog,
    );
    for (let attempt = 0; attempt < AUTHENTICATION_FAILURES_MAX_IN_FLIGHT + 10; attempt += 1) {
      void failures.note(request as unknown as Request, response as unknown as Response, 'person');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(consume).toHaveBeenCalledTimes(AUTHENTICATION_FAILURES_MAX_IN_FLIGHT);
    expect(failures.pending).toBe(AUTHENTICATION_FAILURES_MAX_IN_FLIGHT);
  });

  it('frees its slot whatever happens to the counting', async () => {
    const consume = vi.fn(async () => Promise.reject(new Error('database down')));
    const failures = new AuthenticationFailures(
      { consume } as unknown as RateLimiter,
      { record: vi.fn() } as unknown as AuditLog,
    );
    await failures.note(request as unknown as Request, response as unknown as Response, 'caller');
    expect(failures.pending).toBe(0);
  });
});
