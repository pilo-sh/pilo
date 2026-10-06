import { z } from 'zod';
import {
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_PORT,
  LOG_LEVELS,
  MAX_DATABASE_POOL_SIZE,
  NODE_ENVS,
  ADMIN_SECRET_MIN_LENGTH,
  AUTH_SECRET_MIN_LENGTH,
  DEFAULT_JOBS_POOL_MAX,
  ENCRYPTION_KEY_LENGTH,
  BILLING_ADAPTER_SECRET_MIN_LENGTH,
  INSTANCE_ID_PATTERN,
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
  // Set together (checked when loading): the Stripe adapter's endpoint and this instance's secret
  // for it.
  BILLING_ADAPTER_STRIPE_URL: z.url({ protocol: /^https?$/ }).optional(),
  BILLING_ADAPTER_STRIPE_SECRET: z.string().min(BILLING_ADAPTER_SECRET_MIN_LENGTH).optional(),
});

export const workerEnvSchema = processEnvSchema;

export const apiEnvSchema = processEnvSchema.extend({
  PORT: z.coerce.number().int().min(1).max(65535).default(DEFAULT_PORT),
  // Transitional instance admin secret (ADR-013 § 13): accepted with every admin scope until the
  // delegation issuer exists, then removed. Without it, only admin tokens are accepted.
  ADMIN_SECRET: z.string().min(ADMIN_SECRET_MIN_LENGTH).optional(),
  // Signs authentication data (Better Auth), injected at deployment.
  AUTH_SECRET: z.string().min(AUTH_SECRET_MIN_LENGTH),
  API_DOCS_ENABLED: booleanFromString.optional(),
});
