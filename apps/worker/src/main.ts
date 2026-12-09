import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { loadWorkerConfig } from '@pilo/config';
import { verifyInstanceIdentity } from '@pilo/database';
import { WORKER_LOGGER_CONTEXT } from './worker.constants.js';
import { createWorker } from './worker.js';
import { runProcess } from '@pilo/logging';

async function bootstrap(): Promise<void> {
  const config = loadWorkerConfig();
  // Fail closed before consuming anything if the configured identity is not this instance's.
  await verifyInstanceIdentity(config.database, config.instanceId);
  await createWorker(config, config.healthPort);
  // The mode decides what the worker may connect to: said at start, to be checked by the operator.
  new Logger(WORKER_LOGGER_CONTEXT).log(
    `Worker started: consuming jobs (${config.instanceMode} instance)`,
  );
}

await runProcess('Worker', bootstrap);
