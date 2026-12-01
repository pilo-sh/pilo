import type { TrustedErrorClass } from '@pilo/redaction';

// A kind of background job and its retry policy, declared by the domain that owns it.
export interface JobDefinition<TData extends object> {
  // Unique queue name, e.g. `notifications.deliver-email`.
  name: string;
  retryLimit: number;
  retryDelaySeconds: number;
  retryBackoff: boolean;
  expireInSeconds: number;
  // How long a job may wait (created or retrying) before pg-boss deletes it; pg-boss's default
  // when absent (14 days).
  retentionSeconds?: number;
  // How long a finished job stays in the table; pg-boss's default when absent (7 days).
  deleteAfterSeconds?: number;
  // Error classes whose messages are fixed by the code: a failed job keeps them in its stored
  // error; any other message is withheld (#70).
  trustedErrors?: readonly TrustedErrorClass[];
  // Type marker only: never set at runtime.
  readonly data?: TData;
}

export interface JobContext {
  jobId: string;
  retryCount: number;
}

export type JobHandler<TData extends object> = (data: TData, context: JobContext) => Promise<void>;

// When and how often a job may run.
export interface EnqueueOptions {
  // Not before this instant (a delayed job, kept in the database across restarts).
  startAfter?: Date;
  // At most one queued job with this key: a second enqueue is a no-op.
  singletonKey?: string;
}

// Used by the API and use cases to schedule work.
export interface JobQueue {
  // Resolves to the job id, or null when a job with the same singleton key is already queued.
  enqueue<TData extends object>(
    definition: JobDefinition<TData>,
    data: TData,
    options?: EnqueueOptions,
  ): Promise<string | null>;
}

// Used by the worker process to consume jobs.
export interface JobRunner {
  work<TData extends object>(
    definition: JobDefinition<TData>,
    handler: JobHandler<TData>,
  ): Promise<void>;
}

export type JobsRole = 'producer' | 'worker';

export interface JobsModuleOptions {
  databaseUrl: string;
  poolMax: number;
  // Producers only enqueue; workers also consume and run pg-boss maintenance.
  role: JobsRole;
}
