import type { z } from 'zod';
import { InvalidConfigError } from './config.errors.js';
import {
  apiProcessEnvSchema,
  databaseEnvSchema,
  instanceEnvSchema,
  workerEnvSchema,
} from './config.schemas.js';
import type {
  ApiConfig,
  DatabaseConfig,
  InstanceMode,
  WorkerConfig,
  WorkerEnv,
  WorkerProcessConfig,
} from './config.types.js';

function parse<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv): z.output<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new InvalidConfigError(result.error.issues);
  }
  return result.data;
}

// Operated when the environment says so, by the mode or by the operator key (ADR-022 § 8).
function instanceModeOf(
  parsed: Pick<WorkerEnv, 'INSTANCE_MODE' | 'OPERATOR_API_KEY'>,
): InstanceMode {
  return parsed.INSTANCE_MODE === 'operated' || parsed.OPERATOR_API_KEY !== undefined
    ? 'operated'
    : 'self-hosted';
}

function toWorkerConfig(parsed: WorkerEnv): WorkerConfig {
  return {
    nodeEnv: parsed.NODE_ENV,
    instanceMode: instanceModeOf(parsed),
    instanceId: parsed.INSTANCE_ID,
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

// The migration job needs the database and the instance's identity only.
export function loadInstanceId(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return parse(instanceEnvSchema, env).INSTANCE_ID;
}

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerProcessConfig {
  const parsed = parse(workerEnvSchema, env);
  return { ...toWorkerConfig(parsed), healthPort: parsed.PORT };
}

export function loadApiConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const parsed = parse(apiProcessEnvSchema, env);
  return {
    ...toWorkerConfig(parsed),
    port: parsed.PORT,
    adminSecret: parsed.ADMIN_SECRET,
    operatorApiKey: parsed.OPERATOR_API_KEY,
    authSecret: parsed.AUTH_SECRET,
    // The API reference describes the whole internal contract: off in production unless asked.
    apiDocsEnabled: parsed.API_DOCS_ENABLED ?? parsed.NODE_ENV !== 'production',
    consoleHost: parsed.CONSOLE_HOST,
    consolePlatformUrl: parsed.CONSOLE_PLATFORM_URL,
    setupToken: parsed.SETUP_TOKEN,
  };
}
