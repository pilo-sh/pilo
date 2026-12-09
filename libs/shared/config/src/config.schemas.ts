import { z } from 'zod';
import {
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_PORT,
  LOG_LEVELS,
  MAX_DATABASE_POOL_SIZE,
  NODE_ENVS,
  ADMIN_SECRET_MIN_LENGTH,
  OPERATOR_API_KEY_MIN_LENGTH,
  AUTH_SECRET_MIN_LENGTH,
  SETUP_TOKEN_MAX_LENGTH,
  SETUP_TOKEN_MIN_LENGTH,
  DEFAULT_JOBS_POOL_MAX,
  ENCRYPTION_KEY_LENGTH,
  INSTANCE_ID_PATTERN,
  HOST_NAME_PATTERN,
} from './config.constants.js';

const booleanFromString = z.enum(['true', 'false']).transform((value) => value === 'true');

// Recorded by the first migration job, then immutable (ADR-013 § 3). Optional while the instance
// is still administered with ADMIN_SECRET: without it, no admin token is accepted.
export const instanceEnvSchema = z.object({
  INSTANCE_ID: z.string().regex(INSTANCE_ID_PATTERN).optional(),
});

export const databaseEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  DATABASE_POOL_MAX: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_DATABASE_POOL_SIZE)
    .default(DEFAULT_DATABASE_POOL_MAX),
});

// 32 random bytes, base64-encoded (e.g. `openssl rand -base64 32`), injected at deployment.
const encryptionKeySchema = z
  .base64()
  .transform((value) => Buffer.from(value, 'base64'))
  .refine((key) => key.length === ENCRYPTION_KEY_LENGTH, {
    message: `must decode to ${ENCRYPTION_KEY_LENGTH} bytes`,
  });

const processEnvSchema = databaseEnvSchema.extend({
  ...instanceEnvSchema.shape,
  NODE_ENV: z.enum(NODE_ENVS).default('development'),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('log'),
  ENCRYPTION_KEY: encryptionKeySchema,
  JOBS_POOL_MAX: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_DATABASE_POOL_SIZE)
    .default(DEFAULT_JOBS_POOL_MAX),
});

const portSchema = z.coerce.number().int().min(1).max(65535);

export const workerEnvSchema = processEnvSchema.extend({
  // Optional for the worker: set, it serves its liveness and readiness on it (#316).
  PORT: portSchema.optional(),
});

export const apiEnvSchema = processEnvSchema.extend({
  PORT: portSchema.default(DEFAULT_PORT),
  // Transitional instance admin secret (ADR-013 § 13): accepted with every admin scope until the
  // delegation issuer exists, then removed. Without it, only admin tokens are accepted.
  ADMIN_SECRET: z.string().min(ADMIN_SECRET_MIN_LENGTH).optional(),
  // The operator API's key (ADR-022 § 5), for an operator serving several applications from the
  // instance. Unset: the operator API does not exist.
  OPERATOR_API_KEY: z.string().min(OPERATOR_API_KEY_MIN_LENGTH).optional(),
  // Signs authentication data (Better Auth), injected at deployment.
  AUTH_SECRET: z.string().min(AUTH_SECRET_MIN_LENGTH),
  API_DOCS_ENABLED: booleanFromString.optional(),
  // The host the admin console answers on (`admin.example.com`), lower case. Unset: the console
  // answers on every host the API serves.
  CONSOLE_HOST: z.string().regex(HOST_NAME_PATTERN).optional(),
  // Where the console sends a visitor without a session, instead of its own sign-in page: the
  // cloud operator's sign-in (#327). Unset: the console's sign-in page.
  CONSOLE_SIGN_IN_URL: z.url({ protocol: /^https$/ }).optional(),
  // A setup token the operator chooses, accepted at first run next to the one written to the logs
  // (#318): for platforms whose logs are hard to read. Never logged.
  SETUP_TOKEN: z.string().min(SETUP_TOKEN_MIN_LENGTH).max(SETUP_TOKEN_MAX_LENGTH).optional(),
});

// Each audience has its own credential (ADR-013 § 1): the operator key never opens the admin API.
export const apiProcessEnvSchema = apiEnvSchema.refine(
  (env) => env.OPERATOR_API_KEY === undefined || env.OPERATOR_API_KEY !== env.ADMIN_SECRET,
  { path: ['OPERATOR_API_KEY'], message: 'must differ from ADMIN_SECRET' },
);
