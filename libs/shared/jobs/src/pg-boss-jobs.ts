import { Logger } from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import { DEFAULT_APPLICATION_ID, runInApplication, scopedApplicationId } from '@pilo/database';
import { safeErrorMessage, safeError } from '@pilo/redaction';
import { JobFailedError } from './jobs.errors.js';
import {
  JOB_APPLICATION_KEY,
  JOBS_APPLICATION_NAME,
  JOBS_LOGGER_CONTEXT,
  JOBS_SCHEMA,
} from './jobs.constants.js';
import type {
  EnqueueOptions,
  JobDefinition,
  JobHandler,
  JobQueue,
  JobRunner,
  JobsModuleOptions,
} from './jobs.types.js';

// pg-boss reports errors of its own background work (fetching, maintenance, archiving) as 'error'
// events: without a listener they would crash the process and print raw (#70). Explicit calls
// (start, send, createQueue…) still reject, so a worker that cannot start still fails its boot.
function withErrorListener(boss: PgBoss): PgBoss {
  const logger = new Logger(JOBS_LOGGER_CONTEXT);
  boss.on('error', (error) => {
    logger.error({ message: 'Job queue error', error: safeError(error) });
  });
  return boss;
}

export function createPgBoss(options: JobsModuleOptions): PgBoss {
  return withErrorListener(
    new PgBoss({
      connectionString: options.databaseUrl,
      schema: JOBS_SCHEMA,
      max: options.poolMax,
      application_name: JOBS_APPLICATION_NAME,
      // Schema changes are applied by tools/migrate only (docs/DEPLOY.md).
      migrate: false,
      createSchema: false,
      // Maintenance and cron run in the worker process only.
      supervise: options.role === 'worker',
      schedule: false,
    }),
  );
}

// Installs or upgrades the pg-boss schema. Called by the one-shot migration runner.
export async function installJobsSchema(databaseUrl: string): Promise<void> {
  const boss = withErrorListener(
    new PgBoss({
      connectionString: databaseUrl,
      schema: JOBS_SCHEMA,
      max: 1,
      application_name: JOBS_APPLICATION_NAME,
      migrate: true,
      supervise: false,
      schedule: false,
    }),
  );
  await boss.start();
  await boss.stop({ graceful: false, close: true });
}

// Queues are rows (not schema): creating them is idempotent, so producers and workers ensure
// the queues they use the first time they need them.
class QueueRegistry {
  private readonly ensured = new Map<string, Promise<void>>();

  constructor(private readonly boss: PgBoss) {}

  ensure(definition: JobDefinition<object>): Promise<void> {
    let ensured = this.ensured.get(definition.name);
    if (!ensured) {
      ensured = this.boss
        .createQueue(definition.name, {
          retryLimit: definition.retryLimit,
          retryDelay: definition.retryDelaySeconds,
          retryBackoff: definition.retryBackoff,
          expireInSeconds: definition.expireInSeconds,
          // pg-boss rejects an option set to undefined: absent ones keep its defaults.
          ...(definition.retentionSeconds === undefined
            ? {}
            : { retentionSeconds: definition.retentionSeconds }),
          ...(definition.deleteAfterSeconds === undefined
            ? {}
            : { deleteAfterSeconds: definition.deleteAfterSeconds }),
        })
        .catch((error: unknown) => {
          this.ensured.delete(definition.name);
          throw error;
        });
      this.ensured.set(definition.name, ensured);
    }
    return ensured;
  }
}

// Starts pg-boss at most once; a failed start is retried by the next call. Producers start it
// lazily (an unreachable database must not prevent the API from booting and reporting itself
// not ready); workers start it at boot.
export class PgBossJobQueue implements JobQueue, JobRunner {
  private readonly queues: QueueRegistry;
  private starting: Promise<void> | undefined;

  constructor(private readonly boss: PgBoss) {
    this.queues = new QueueRegistry(boss);
  }

  start(): Promise<void> {
    this.starting ??= this.boss.start().then(
      () => undefined,
      (error: unknown) => {
        this.starting = undefined;
        throw error;
      },
    );
    return this.starting;
  }

  async stop(timeoutMs: number): Promise<void> {
    if (!this.starting) {
      return;
    }
    await this.starting.catch(() => undefined);
    await this.boss.stop({ graceful: true, close: true, timeout: timeoutMs });
    this.starting = undefined;
  }

  async enqueue<TData extends object>(
    definition: JobDefinition<TData>,
    data: TData,
    options: EnqueueOptions = {},
  ): Promise<string | null> {
    await this.start();
    await this.queues.ensure(definition);
    // A job runs for the application it was enqueued for (#324). The default application is
    // not written: a job without one runs for it, as jobs queued before applications existed.
    const applicationId = scopedApplicationId();
    const id = await this.boss.send(
      definition.name,
      applicationId === undefined || applicationId === DEFAULT_APPLICATION_ID
        ? data
        : { ...data, [JOB_APPLICATION_KEY]: applicationId },
      { startAfter: options.startAfter, singletonKey: options.singletonKey },
    );
    // pg-boss returns null only when a singleton job is already queued.
    if (id === null && options.singletonKey === undefined) {
      throw new Error(`Job "${definition.name}" was not enqueued`);
    }
    return id;
  }

  async work<TData extends object>(
    definition: JobDefinition<TData>,
    handler: JobHandler<TData>,
  ): Promise<void> {
    await this.start();
    await this.queues.ensure(definition);
    // One job per call: a failure fails (and retries) only that job. What pg-boss stores of a
    // failure is a safe error, without the original as its cause: never SQL, parameters or a
    // provider's answer (#70). Retries and backoff are unchanged: the job still fails.
    await this.boss.work<TData>(definition.name, { batchSize: 1 }, async ([job]) => {
      if (!job) {
        return;
      }
      // Jobs enqueued before applications existed, or outside any, run for the default one.
      const { [JOB_APPLICATION_KEY]: applicationId, ...data } = job.data as TData &
        Record<typeof JOB_APPLICATION_KEY, unknown>;
      try {
        await runInApplication(
          typeof applicationId === 'string' ? applicationId : DEFAULT_APPLICATION_ID,
          () => handler(data as TData, { jobId: job.id, retryCount: job.retryCount }),
        );
      } catch (error) {
        throw new JobFailedError(safeErrorMessage(error, { trusted: definition.trustedErrors }));
      }
    });
  }
}
