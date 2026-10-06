import type { z } from 'zod';
import { InvalidConfigError } from './config.errors.js';
import {
  apiEnvSchema,
  databaseEnvSchema,
  instanceEnvSchema,
  workerEnvSchema,
} from './config.schemas.js';
import type {
  ApiConfig,
  BillingAdapterConfig,
  DatabaseConfig,
  WorkerConfig,
} from './config.types.js';

function parse<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv): z.output<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new InvalidConfigError(result.error.issues);
  }
  return result.data;
}

// An adapter needs both its endpoint and its secret: one without the other is a deployment error.
function billingAdapters(
  parsed: z.output<typeof workerEnvSchema>,
): Record<string, BillingAdapterConfig> {
  const url = parsed.BILLING_ADAPTER_STRIPE_URL;
  const secret = parsed.BILLING_ADAPTER_STRIPE_SECRET;
  if ((url === undefined) !== (secret === undefined)) {
    throw new InvalidConfigError([
      {
        code: 'custom',
        path: [url === undefined ? 'BILLING_ADAPTER_STRIPE_URL' : 'BILLING_ADAPTER_STRIPE_SECRET'],
        message: 'BILLING_ADAPTER_STRIPE_URL and BILLING_ADAPTER_STRIPE_SECRET are set together',
        input: undefined,
      },
    ]);
  }
  return url !== undefined && secret !== undefined ? { stripe: { url, secret } } : {};
}

function toWorkerConfig(parsed: z.output<typeof workerEnvSchema>): WorkerConfig {
  return {
    nodeEnv: parsed.NODE_ENV,
    instanceId: parsed.INSTANCE_ID,
    logLevel: parsed.LOG_LEVEL,
    database: { url: parsed.DATABASE_URL, poolMax: parsed.DATABASE_POOL_MAX },
    jobs: { databaseUrl: parsed.DATABASE_URL, poolMax: parsed.JOBS_POOL_MAX },
    encryptionKey: parsed.ENCRYPTION_KEY,
    billingAdapters: billingAdapters(parsed),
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
