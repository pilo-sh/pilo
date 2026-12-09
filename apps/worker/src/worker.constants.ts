export const WORKER_LOGGER_CONTEXT = 'Worker';

// The port the worker serves its health on, when the configuration sets one (#316).
export const WORKER_HEALTH_PORT = Symbol('WORKER_HEALTH_PORT');

export const WORKER_HEALTH_PATHS = {
  live: '/health/live',
  ready: '/health/ready',
} as const;

// How often a running worker reads the instance's recorded mode again (#401): an instance that
// becomes operated while it runs stops it within this delay.
export const INSTANCE_MODE_WATCH_INTERVAL_MS = 30_000;
