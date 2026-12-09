// Nest injection tokens.
export const JOB_QUEUE = Symbol('JOB_QUEUE');
export const JOB_RUNNER = Symbol('JOB_RUNNER');
export const JOBS_OPTIONS = Symbol('JOBS_OPTIONS');

// pg-boss keeps its tables in this schema, installed by tools/migrate only.
export const JOBS_SCHEMA = 'pgboss';
export const JOBS_APPLICATION_NAME = 'platform-jobs';

// Graceful shutdown: active jobs get this long to finish before being released for retry.
export const JOBS_SHUTDOWN_TIMEOUT_MS = 30_000;

export const JOBS_LOGGER_CONTEXT = 'Jobs';

// The key under which a job's data carries the application it was enqueued for (#324). The
// worker strips it before calling the handler, which never sees it.
export const JOB_APPLICATION_KEY = 'piloApplicationId';

// The table pg-boss keeps every job in, whatever its queue and state.
export const JOBS_TABLE = `${JOBS_SCHEMA}.job`;
