import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { LOG_LEVELS, type WorkerConfig } from '@pilo/config';
import { RedactingLogger } from '@pilo/logging';
import { WorkerModule } from './worker.module.js';

export async function createWorker(
  config: WorkerConfig,
  healthPort?: number,
): Promise<INestApplicationContext> {
  const worker = await NestFactory.createApplicationContext(
    WorkerModule.forRoot(config, healthPort),
    {
      // Every log line is redacted before it is written (#70).
      logger: new RedactingLogger({
        json: config.nodeEnv === 'production',
        logLevels: LOG_LEVELS.slice(0, LOG_LEVELS.indexOf(config.logLevel) + 1),
      }),
    },
  );
  // SIGTERM / SIGINT: stop consuming, finish or release active jobs, close pools (DEPLOY.md).
  worker.enableShutdownHooks();
  return worker;
}
