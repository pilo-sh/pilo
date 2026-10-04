import {
  type DynamicModule,
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { JOB_QUEUE, JOB_RUNNER, JOBS_OPTIONS, JOBS_SHUTDOWN_TIMEOUT_MS } from './jobs.constants.js';
import type { JobsModuleOptions } from './jobs.types.js';
import { createPgBoss, PgBossJobQueue } from './pg-boss-jobs.js';

@Global()
@Module({})
export class JobsModule implements OnModuleInit, OnApplicationShutdown {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: PgBossJobQueue,
    @Inject(JOBS_OPTIONS) private readonly options: JobsModuleOptions,
  ) {}

  static forRoot(options: JobsModuleOptions): DynamicModule {
    const queue = new PgBossJobQueue(createPgBoss(options));
    const providers = [
      { provide: JOBS_OPTIONS, useValue: options },
      { provide: JOB_QUEUE, useValue: queue },
      ...(options.role === 'worker' ? [{ provide: JOB_RUNNER, useValue: queue }] : []),
    ];
    return {
      module: JobsModule,
      providers,
      exports: [JOB_QUEUE, ...(options.role === 'worker' ? [JOB_RUNNER] : [])],
    };
  }

  // Workers need the queue to do anything: they start (and fail fast) at boot.
  async onModuleInit(): Promise<void> {
    if (this.options.role === 'worker') {
      await this.queue.start();
    }
  }

  // Stops fetching new jobs, lets active ones finish (or releases them), then closes the pool.
  async onApplicationShutdown(): Promise<void> {
    await this.queue.stop(JOBS_SHUTDOWN_TIMEOUT_MS);
  }
}
