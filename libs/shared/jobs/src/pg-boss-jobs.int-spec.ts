import { clearJobs, testDatabaseUrl } from '@pilo-platform/testing';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { JobDefinition } from './jobs.types.js';
import { createPgBoss, PgBossJobQueue } from './pg-boss-jobs.js';

const definition: JobDefinition<{ value: string }> = {
  name: 'tests.echo',
  retryLimit: 1,
  retryDelaySeconds: 1,
  retryBackoff: false,
  expireInSeconds: 30,
};

function waitFor(condition: () => boolean, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const check = () => {
      if (condition()) {
        resolve();
      } else if (Date.now() > deadline) {
        reject(new Error('Timed out'));
      } else {
        setTimeout(check, 100);
      }
    };
    check();
  });
}

describe('PgBossJobQueue', () => {
  const pool = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  const producerBoss = createPgBoss({
    databaseUrl: testDatabaseUrl(),
    poolMax: 2,
    role: 'producer',
  });
  const workerBoss = createPgBoss({ databaseUrl: testDatabaseUrl(), poolMax: 2, role: 'worker' });
  const producer = new PgBossJobQueue(producerBoss);
  const worker = new PgBossJobQueue(workerBoss);

  beforeAll(async () => {
    await clearJobs(pool);
    await Promise.all([producerBoss.start(), workerBoss.start()]);
  });
  afterAll(async () => {
    await Promise.all([
      producerBoss.stop({ graceful: false, close: true }),
      workerBoss.stop({ graceful: false, close: true }),
    ]);
    await pool.end();
  });

  it('delivers enqueued jobs to the worker and retries failures', async () => {
    const received: { value: string; retryCount: number }[] = [];
    await worker.work(definition, async (data, context) => {
      received.push({ value: data.value, retryCount: context.retryCount });
      if (data.value === 'flaky' && context.retryCount === 0) {
        throw new Error('first attempt fails');
      }
    });

    const id = await producer.enqueue(definition, { value: 'hello' });
    expect(id).toEqual(expect.any(String));
    await producer.enqueue(definition, { value: 'flaky' });

    await waitFor(() => received.filter((job) => job.value === 'flaky').length === 2);
    expect(received).toContainEqual({ value: 'hello', retryCount: 0 });
    expect(received).toContainEqual({ value: 'flaky', retryCount: 1 });
  });
});
