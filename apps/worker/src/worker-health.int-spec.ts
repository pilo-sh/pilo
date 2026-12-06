import 'reflect-metadata';
import type { INestApplicationContext } from '@nestjs/common';
import { loadWorkerConfig } from '@pilo/config';
import { testDatabaseUrl } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WorkerHealthServer } from './worker-health.server.js';
import { createWorker } from './worker.js';

const config = loadWorkerConfig({
  NODE_ENV: 'test',
  DATABASE_URL: testDatabaseUrl(),
  ENCRYPTION_KEY: Buffer.alloc(32, 3).toString('base64'),
  LOG_LEVEL: 'fatal',
});

describe('worker health (#316)', () => {
  let worker: INestApplicationContext;
  let base: string;

  beforeAll(async () => {
    // Port 0: the system picks a free one.
    worker = await createWorker(config, 0);
    await worker.init();
    base = `http://127.0.0.1:${worker.get(WorkerHealthServer).boundPort}`;
  });

  afterAll(async () => {
    await worker.close();
  });

  it('is live and ready while PostgreSQL is reachable', async () => {
    const live = await fetch(`${base}/health/live`);
    expect(live.status).toBe(200);
    expect(await live.json()).toEqual({ status: 'ok' });
    const ready = await fetch(`${base}/health/ready`);
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ status: 'ok' });
  });

  it('serves nothing else', async () => {
    expect((await fetch(`${base}/`)).status).toBe(404);
    expect((await fetch(`${base}/v1/admin/organizations`)).status).toBe(404);
    expect((await fetch(`${base}/health/live`, { method: 'POST' })).status).toBe(404);
  });

  it('reports unready once it shuts down', async () => {
    const server = worker.get(WorkerHealthServer);
    server.beforeApplicationShutdown();
    const ready = await fetch(`${base}/health/ready`);
    expect(ready.status).toBe(503);
    expect(await ready.json()).toEqual({ status: 'unavailable' });
  });
});

describe('worker without a health port', () => {
  it('serves no HTTP', async () => {
    const worker = await createWorker(config);
    await worker.init();
    expect(() => worker.get(WorkerHealthServer)).toThrow();
    await worker.close();
  });
});
