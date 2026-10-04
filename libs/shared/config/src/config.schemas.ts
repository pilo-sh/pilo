import { z } from 'zod';
import {
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_PORT,
  LOG_LEVELS,
  MAX_DATABASE_POOL_SIZE,
  NODE_ENVS,
  SERVICE_TOKEN_MIN_LENGTH,
} from './config.constants.js';

const booleanFromString = z.enum(['true', 'false']).transform((value) => value === 'true');

export const databaseEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  DATABASE_POOL_MAX: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_DATABASE_POOL_SIZE)
    .default(DEFAULT_DATABASE_POOL_MAX),
});

export const apiEnvSchema = databaseEnvSchema.extend({
  NODE_ENV: z.enum(NODE_ENVS).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(DEFAULT_PORT),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('log'),
  BFF_SERVICE_TOKEN: z.string().min(SERVICE_TOKEN_MIN_LENGTH),
  API_DOCS_ENABLED: booleanFromString.optional(),
});
