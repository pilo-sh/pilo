import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { loadWorkerConfig } from '@pilo/config';
import {
  DATABASE,
  type Database,
  InstanceModeMismatchError,
  readInstanceMode,
  verifyInstanceIdentity,
  verifyInstanceMode,
} from '@pilo/database';
import { watchInstanceMode } from './instance-mode-watch.js';
import { INSTANCE_MODE_WATCH_INTERVAL_MS, WORKER_LOGGER_CONTEXT } from './worker.constants.js';
import { createWorker } from './worker.js';
import { runProcess } from '@pilo/logging';
import { safeError } from '@pilo/redaction';

async function bootstrap(): Promise<void> {
  const config = loadWorkerConfig();
  // Fail closed before consuming anything if the configured identity is not this instance's.
  await verifyInstanceIdentity(config.database, config.instanceId);
  // The same for who runs the instance: the mode decides what the worker may connect to, and the
  // API, which knows it for sure, recorded it (#401). The worker never takes its own word for it.
  await verifyInstanceMode(config.database, config.instanceMode);
  const worker = await createWorker(config, config.healthPort);
  const logger = new Logger(WORKER_LOGGER_CONTEXT);
  logger.log(`Worker started: consuming jobs (${config.instanceMode} instance)`);
  const database = worker.get<Database>(DATABASE);
  watchInstanceMode({
    read: () => readInstanceMode(database),
    configured: config.instanceMode,
    intervalMs: INSTANCE_MODE_WATCH_INTERVAL_MS,
    // The instance changed hands while the worker ran: stop, and let the restart decide.
    onMismatch: async (error) => {
      logger.fatal(`Worker stopping: ${error.message}`);
      await worker.close();
      process.exit(1);
    },
    onUnreadable: (error) =>
      logger.warn({ message: "The instance's mode could not be read", error: safeError(error) }),
  });
}

// A start refused for the instance's mode says which variable to set.
await runProcess('Worker', bootstrap, [InstanceModeMismatchError]);
