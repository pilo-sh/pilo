import { z } from 'zod';

const booleanFromString = z.enum(['true', 'false']).transform((value) => value === 'true');

const nodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');

const databaseEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
});

const apiEnvSchema = databaseEnvSchema.extend({
  NODE_ENV: nodeEnvSchema,
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'log', 'debug', 'verbose']).default('log'),
  BFF_SERVICE_TOKEN: z.string().min(32),
  API_DOCS_ENABLED: booleanFromString.optional(),
});

export interface DatabaseConfig {
  url: string;
  poolMax: number;
}

export interface ApiConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  logLevel: 'fatal' | 'error' | 'warn' | 'log' | 'debug' | 'verbose';
  database: DatabaseConfig;
  bffServiceToken: string;
  apiDocsEnabled: boolean;
}

export class InvalidConfigError extends Error {
  constructor(issues: z.core.$ZodIssue[]) {
    // Only variable names and rule violations: values may be secrets.
    const details = issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    super(`Invalid environment configuration: ${details}`);
    this.name = 'InvalidConfigError';
  }
}

function parse<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv): z.output<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new InvalidConfigError(result.error.issues);
  }
  return result.data;
}

export function loadDatabaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const parsed = parse(databaseEnvSchema, env);
  return { url: parsed.DATABASE_URL, poolMax: parsed.DATABASE_POOL_MAX };
}

export function loadApiConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const parsed = parse(apiEnvSchema, env);
  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    logLevel: parsed.LOG_LEVEL,
    database: { url: parsed.DATABASE_URL, poolMax: parsed.DATABASE_POOL_MAX },
    bffServiceToken: parsed.BFF_SERVICE_TOKEN,
    // The API reference describes the whole internal contract: off in production unless asked.
    apiDocsEnabled: parsed.API_DOCS_ENABLED ?? parsed.NODE_ENV !== 'production',
  };
}
