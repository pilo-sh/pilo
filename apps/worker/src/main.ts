import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { loadWorkerConfig } from '@pilo-platform/config';
import { WORKER_LOGGER_CONTEXT } from './worker.constants.js';
import { createWorker } from './worker.js';

async function bootstrap(): Promise<void> {
  await createWorker(loadWorkerConfig());
  new Logger(WORKER_LOGGER_CONTEXT).log('Worker started: consuming jobs');
}

await bootstrap();
