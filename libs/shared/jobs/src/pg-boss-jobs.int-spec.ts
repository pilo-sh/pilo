import { clearJobs, testDatabaseUrl } from '@pilo/testing';
import { Pool } from 'pg';
import { DEFAULT_APPLICATION_ID, runInApplication, scopedApplicationId } from '@pilo/database';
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

  it('runs a job for the application it was enqueued for (#324)', async () => {
    const scoped: JobDefinition<{ value: string }> = { ...definition, name: 'tests.scoped' };
    const received: { data: object; applicationId: string | undefined }[] = [];
    await worker.work(scoped, async (data) => {
      received.push({ data, applicationId: scopedApplicationId() });
    });

    await runInApplication('app_70000000000000000000000000', () =>
      producer.enqueue(scoped, { value: 'other' }),
    );
    // Enqueued outside any application, as jobs queued before applications existed.
    await producer.enqueue(scoped, { value: 'none' });

    await waitFor(() => received.length === 2);
    // The handler never sees the key that carries the application.
    expect(received).toContainEqual({
      data: { value: 'other' },
      applicationId: 'app_70000000000000000000000000',
    });
    expect(received).toContainEqual({
      data: { value: 'none' },
      applicationId: DEFAULT_APPLICATION_ID,
    });
  });

  it('listens to its own background errors, so they never crash the process raw (#70)', () => {
    expect(workerBoss.listenerCount('error')).toBe(1);
    expect(producerBoss.listenerCount('error')).toBe(1);
  });

  it('stores a safe error only, and keeps the retries (#70)', async () => {
    const SENTINEL = 'sentinel-job-0b6e';
    const failing: JobDefinition<{ value: string }> = {
      name: 'tests.failing',
      retryLimit: 1,
      retryDelaySeconds: 1,
      retryBackoff: false,
      expireInSeconds: 30,
    };
    let attempts = 0;
    await worker.work(failing, async () => {
      attempts += 1;
      // What a database driver throws: query and parameters in the message and properties.
      throw Object.assign(new Error(`Failed query: update x set url = $1\nparams: ${SENTINEL}`), {
        name: 'DrizzleQueryError',
        params: [SENTINEL],
        cause: Object.assign(new Error(`invalid input ${SENTINEL}`), {
          code: '22P02',
          detail: SENTINEL,
        }),
      });
    });
    const id = await producer.enqueue(failing, { value: 'x' });
    // The first attempt and its retry both fail: the job ends failed.
    await waitFor(() => attempts >= 2);
    const read = async () =>
      (
        await pool.query<{ state: string; retry_count: number; output: unknown }>(
          'select state, retry_count, output from pgboss.job where id = $1',
          [id],
        )
      ).rows[0];
    for (let attempt = 0; attempt < 50 && (await read())?.state !== 'failed'; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const job = await read();
    expect(job?.state).toBe('failed');
    expect(job?.retry_count).toBe(1);
    expect(JSON.stringify(job?.output)).not.toContain(SENTINEL);
    expect(job?.output).toMatchObject({
      name: 'JobFailedError',
      message: 'DrizzleQueryError: details withheld ← Error: details withheld (22P02)',
    });
    // No cause crossed into pg-boss.
    expect(JSON.stringify(job?.output)).not.toContain('"cause"');
  });
});
