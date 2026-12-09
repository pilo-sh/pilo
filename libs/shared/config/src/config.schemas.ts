import { z } from 'zod';
import {
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_PORT,
  LOG_LEVELS,
  MAX_DATABASE_POOL_SIZE,
  NODE_ENVS,
  INSTANCE_MODES,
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
  // Who runs the instance (ADR-022 § 8), for a process that holds no operator key: the worker of
  // an operated instance is given `operated`. Optional where the operator key says it already.
  INSTANCE_MODE: z.enum(INSTANCE_MODES).optional(),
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

// A base address other paths are appended to: nothing after its path, and no slash at its end.
function isPlatformBase(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.search && !url.hash && !url.username && !url.password && !value.endsWith('/');
}

const portSchema = z.coerce.number().int().min(1).max(65535);

// One fact, said once or twice but never two ways: the mode and the operator key agree.
function modeAgreesWithKey(env: { INSTANCE_MODE?: string; OPERATOR_API_KEY?: string }): boolean {
  return env.INSTANCE_MODE !== 'self-hosted' || env.OPERATOR_API_KEY === undefined;
}

const MODE_DISAGREEMENT = {
  path: ['INSTANCE_MODE'],
  message: 'contradicts OPERATOR_API_KEY: an instance with an operator key is operated',
};

export const workerEnvSchema = processEnvSchema
  .extend({
    // Optional for the worker: set, it serves its liveness and readiness on it (#316).
    PORT: portSchema.optional(),
    // The worker never uses the operator key. When its environment is the API's, the key's
    // presence alone tells it the instance is operated; INSTANCE_MODE says it without the key.
    OPERATOR_API_KEY: z.string().optional(),
  })
  .refine(modeAgreesWithKey, MODE_DISAGREEMENT);

export const apiEnvSchema = processEnvSchema.extend({
  PORT: portSchema.default(DEFAULT_PORT),
  // Transitional instance admin secret (ADR-013 § 13): accepted with every admin scope until the
  // delegation issuer exists, then removed. Without it, only admin tokens are accepted.
  ADMIN_SECRET: z.string().min(ADMIN_SECRET_MIN_LENGTH).optional(),
  // The operator API's key (ADR-022 § 5), for an operator serving several applications from the
  // instance. Set, the instance is operated (ADR-022 § 8); unset, the operator API does not exist.
  OPERATOR_API_KEY: z.string().min(OPERATOR_API_KEY_MIN_LENGTH).optional(),
  // Signs authentication data (Better Auth), injected at deployment.
  AUTH_SECRET: z.string().min(AUTH_SECRET_MIN_LENGTH),
  API_DOCS_ENABLED: booleanFromString.optional(),
  // The host the admin console answers on (`admin.example.com`), lower case. Unset: the console
  // answers on every host the API serves.
  CONSOLE_HOST: z.string().regex(HOST_NAME_PATTERN).optional(),
  // The platform API the console calls in cloud mode (ADR-022 § 3, docs/CONSOLE_PLATFORM.md): an
  // HTTPS address without credentials, query, fragment or trailing slash. Set with the operator
  // key, never alone; unset: no cloud mode.
  CONSOLE_PLATFORM_URL: z
    .url({ protocol: /^https$/ })
    .refine(isPlatformBase, 'expected an HTTPS address without a trailing slash')
    .optional(),
  // A setup token the operator chooses, accepted at first run next to the one written to the logs
  // (#318): for platforms whose logs are hard to read. Never logged.
  SETUP_TOKEN: z.string().min(SETUP_TOKEN_MIN_LENGTH).max(SETUP_TOKEN_MAX_LENGTH).optional(),
});

// Each audience has its own credential (ADR-013 § 1): the operator key never opens the admin API.
export const apiProcessEnvSchema = apiEnvSchema
  .refine(modeAgreesWithKey, MODE_DISAGREEMENT)
  // The API of an operated instance holds the operator key: the mode alone would leave an
  // operated instance without its operator API.
  .refine((env) => env.INSTANCE_MODE !== 'operated' || env.OPERATOR_API_KEY !== undefined, {
    path: ['OPERATOR_API_KEY'],
    message: 'is required with INSTANCE_MODE=operated',
  })
  .refine(
    (env) => env.OPERATOR_API_KEY === undefined || env.OPERATOR_API_KEY !== env.ADMIN_SECRET,
    { path: ['OPERATOR_API_KEY'], message: 'must differ from ADMIN_SECRET' },
  )
  // An operated instance is one fact, set whole or not at all (ADR-022 § 8): the operator key and
  // the platform its console signs developers in with. Either alone would leave a console nobody
  // can sign in to.
  .refine((env) => env.OPERATOR_API_KEY === undefined || env.CONSOLE_PLATFORM_URL !== undefined, {
    path: ['CONSOLE_PLATFORM_URL'],
    message: 'is required with OPERATOR_API_KEY: an operated instance signs in through a platform',
  })
  .refine((env) => env.CONSOLE_PLATFORM_URL === undefined || env.OPERATOR_API_KEY !== undefined, {
    path: ['OPERATOR_API_KEY'],
    message: 'is required with CONSOLE_PLATFORM_URL: a platform reaches the instance with it',
  })
  // An operated instance has no first run (ADR-022 § 8): a setup token there would be a way in
  // that nothing uses.
  .refine((env) => env.OPERATOR_API_KEY === undefined || env.SETUP_TOKEN === undefined, {
    path: ['SETUP_TOKEN'],
    message: 'has no use with OPERATOR_API_KEY: an operated instance has no first run',
  });
