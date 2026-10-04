export const NODE_ENVS = ['development', 'test', 'production'] as const;
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'] as const;

export const DEFAULT_PORT = 3000;
export const DEFAULT_DATABASE_POOL_MAX = 10;
export const MAX_DATABASE_POOL_SIZE = 100;
export const ADMIN_SECRET_MIN_LENGTH = 32;
export const AUTH_SECRET_MIN_LENGTH = 32;
export const ENCRYPTION_KEY_LENGTH = 32;
export const DEFAULT_JOBS_POOL_MAX = 2;
