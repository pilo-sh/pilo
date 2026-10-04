import type { z } from 'zod';
import { InvalidConfigError } from './config.errors.js';
import { apiEnvSchema, databaseEnvSchema, workerEnvSchema } from './config.schemas.js';
import type { ApiConfig, DatabaseConfig, WorkerConfig } from './config.types.js';

function parse<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv): z.output<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new InvalidConfigError(result.error.issues);
  }
  return result.data;
}

function toWorkerConfig(parsed: z.output<typeof workerEnvSchema>): WorkerConfig {
  return {
    nodeEnv: parsed.NODE_ENV,
    logLevel: parsed.LOG_LEVEL,
    database: { url: parsed.DATABASE_URL, poolMax: parsed.DATABASE_POOL_MAX },
    jobs: { databaseUrl: parsed.DATABASE_URL, poolMax: parsed.JOBS_POOL_MAX },
    encryptionKey: parsed.ENCRYPTION_KEY,
  };
}

export function loadDatabaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const parsed = parse(databaseEnvSchema, env);
  return { url: parsed.DATABASE_URL, poolMax: parsed.DATABASE_POOL_MAX };
}

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  return toWorkerConfig(parse(workerEnvSchema, env));
}

export function loadApiConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const parsed = parse(apiEnvSchema, env);
  return {
    ...toWorkerConfig(parsed),
    port: parsed.PORT,
    adminSecret: parsed.ADMIN_SECRET,
    authSecret: parsed.AUTH_SECRET,
    // The API reference describes the whole internal contract: off in production unless asked.
    apiDocsEnabled: parsed.API_DOCS_ENABLED ?? parsed.NODE_ENV !== 'production',
  };
}
