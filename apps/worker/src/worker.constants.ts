export const WORKER_LOGGER_CONTEXT = 'Worker';

// The port the worker serves its health on, when the configuration sets one (#316).
export const WORKER_HEALTH_PORT = Symbol('WORKER_HEALTH_PORT');

export const WORKER_HEALTH_PATHS = {
  live: '/health/live',
  ready: '/health/ready',
} as const;
