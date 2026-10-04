import { createDatabaseConnection } from '@pilo-platform/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PostgresRateLimiter } from './postgres-rate-limiter.js';
import { RateLimitExceededError } from './rate-limit.errors.js';

describe('PostgresRateLimiter', () => {
  const { pool, db } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 20 });
  const limiter = new PostgresRateLimiter(db);
  const rule = { name: 'test.rule', limit: 3, windowSeconds: 60 };

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('allows hits up to the limit, then reports when to retry', async () => {
    for (let hit = 0; hit < 3; hit += 1) {
      await limiter.consume(rule, '203.0.113.7');
    }
    const error = await limiter.consume(rule, '203.0.113.7').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RateLimitExceededError);
    expect((error as RateLimitExceededError).retryAfterSeconds).toBeGreaterThan(0);
    expect((error as RateLimitExceededError).retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it('counts subjects and rules separately', async () => {
    for (let hit = 0; hit < 3; hit += 1) {
      await limiter.consume(rule, 'a@example.com');
    }
    await expect(limiter.consume(rule, 'b@example.com')).resolves.toBeUndefined();
    await expect(
      limiter.consume({ ...rule, name: 'other.rule' }, 'a@example.com'),
    ).resolves.toBeUndefined();
  });

  it('is atomic across concurrent hits (several API replicas)', async () => {
    const concurrentRule = { name: 'test.concurrent', limit: 10, windowSeconds: 60 };
    const results = await Promise.allSettled(
      Array.from({ length: 40 }, () => limiter.consume(concurrentRule, 'same-subject')),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(10);
  });

  it('starts a new window once the previous one is over', async () => {
    const shortRule = { name: 'test.short', limit: 1, windowSeconds: 1 };
    await limiter.consume(shortRule, 'subject');
    await expect(limiter.consume(shortRule, 'subject')).rejects.toThrow(RateLimitExceededError);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await expect(limiter.consume(shortRule, 'subject')).resolves.toBeUndefined();
  });

  it('never stores the raw subject', async () => {
    await limiter.consume(rule, 'ada@example.com');
    const { rows } = await pool.query<{ key: string }>('select key from rate_limit_counters');
    expect(rows[0]?.key).toMatch(/^test\.rule:[0-9a-f]{64}$/);
  });
});
