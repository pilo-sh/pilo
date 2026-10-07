import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { loadWorkerConfig } from '@pilo-platform/config';
import { verifyInstanceIdentity } from '@pilo-platform/database';
import { WORKER_LOGGER_CONTEXT } from './worker.constants.js';
import { createWorker } from './worker.js';
import { runProcess } from '@pilo-platform/logging';

async function bootstrap(): Promise<void> {
  const config = loadWorkerConfig();
  // Fail closed before consuming anything if the configured identity is not this instance's.
  await verifyInstanceIdentity(config.database, config.instanceId);
  await createWorker(config);
  new Logger(WORKER_LOGGER_CONTEXT).log('Worker started: consuming jobs');
}

await runProcess('Worker', bootstrap);
