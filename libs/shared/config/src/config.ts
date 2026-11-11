import type { z } from 'zod';
import { STRIPE_ADAPTER_VARIABLES, WORKLOAD_TLS_VARIABLES } from './config.constants.js';
import { InvalidConfigError } from './config.errors.js';
import {
  apiEnvSchema,
  databaseEnvSchema,
  instanceEnvSchema,
  workerEnvSchema,
} from './config.schemas.js';
import type {
  AdapterSecurity,
  ApiConfig,
  BillingAdapterConfig,
  DatabaseConfig,
  WorkerConfig,
  WorkerEnv,
  WorkloadTlsConfig,
} from './config.types.js';

function parse<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv): z.output<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new InvalidConfigError(result.error.issues);
  }
  return result.data;
}

function invalid(variable: string, message: string): InvalidConfigError {
  return new InvalidConfigError([{ code: 'custom', path: [variable], message, input: undefined }]);
}

// All three files or none.
function workloadTls(parsed: WorkerEnv): WorkloadTlsConfig | undefined {
  const certFile = parsed.WORKLOAD_TLS_CERT_FILE;
  const keyFile = parsed.WORKLOAD_TLS_KEY_FILE;
  const trustFile = parsed.WORKLOAD_TLS_TRUST_FILE;
  if (certFile !== undefined && keyFile !== undefined && trustFile !== undefined) {
    return { certFile, keyFile, trustFile };
  }
  const missing = WORKLOAD_TLS_VARIABLES.filter((variable) => parsed[variable] === undefined);
  if (missing.length === WORKLOAD_TLS_VARIABLES.length) {
    return undefined;
  }
  throw invalid(missing[0] ?? WORKLOAD_TLS_VARIABLES[0], 'the workload TLS files are set together');
}

// An adapter is configured completely, in exactly one explicit security mode, or not at all: any
// other combination is a deployment error, never a guess (#99).
function stripeAdapterSecurity(parsed: WorkerEnv, url: URL): AdapterSecurity {
  const secret = parsed.BILLING_ADAPTER_STRIPE_SECRET;
  const peerIdentity = parsed.BILLING_ADAPTER_STRIPE_PEER_IDENTITY;
  switch (parsed.BILLING_ADAPTER_STRIPE_SECURITY_MODE) {
    case 'shared-secret':
      if (secret === undefined) {
        throw invalid('BILLING_ADAPTER_STRIPE_SECRET', 'required in shared-secret mode');
      }
      if (peerIdentity !== undefined) {
        throw invalid('BILLING_ADAPTER_STRIPE_PEER_IDENTITY', 'only used in mtls mode');
      }
      return { mode: 'shared-secret', secret };
    case 'mtls':
      if (peerIdentity === undefined) {
        throw invalid('BILLING_ADAPTER_STRIPE_PEER_IDENTITY', 'required in mtls mode');
      }
      if (secret !== undefined) {
        throw invalid('BILLING_ADAPTER_STRIPE_SECRET', 'not used in mtls mode');
      }
      if (url.protocol !== 'https:') {
        throw invalid('BILLING_ADAPTER_STRIPE_URL', 'must be https in mtls mode');
      }
      if (parsed.WORKLOAD_TLS_CERT_FILE === undefined) {
        throw invalid('WORKLOAD_TLS_CERT_FILE', 'required by an adapter in mtls mode');
      }
      return { mode: 'mtls', peerIdentity };
    default:
      throw invalid('BILLING_ADAPTER_STRIPE_SECURITY_MODE', 'required with an adapter URL');
  }
}

function billingAdapters(parsed: WorkerEnv): Record<string, BillingAdapterConfig> {
  const url = parsed.BILLING_ADAPTER_STRIPE_URL;
  if (url === undefined) {
    const stray = STRIPE_ADAPTER_VARIABLES.find((variable) => parsed[variable] !== undefined);
    if (stray) {
      throw invalid(stray, 'requires BILLING_ADAPTER_STRIPE_URL');
    }
    return {};
  }
  return { stripe: { url, security: stripeAdapterSecurity(parsed, new URL(url)) } };
}

// The workload TLS files belong to mtls mode only: set without an adapter in mtls mode (for
// example next to a shared-secret adapter), they are a deployment error, never ignored.
function mtlsMaterial(
  parsed: WorkerEnv,
  adapters: Record<string, BillingAdapterConfig>,
): WorkloadTlsConfig | undefined {
  if (Object.values(adapters).some(({ security }) => security.mode === 'mtls')) {
    return workloadTls(parsed);
  }
  const stray = WORKLOAD_TLS_VARIABLES.find((variable) => parsed[variable] !== undefined);
  if (stray) {
    throw invalid(stray, 'only used by an adapter in mtls mode');
  }
  return undefined;
}

function toWorkerConfig(parsed: WorkerEnv): WorkerConfig {
  const adapters = billingAdapters(parsed);
  return {
    nodeEnv: parsed.NODE_ENV,
    instanceId: parsed.INSTANCE_ID,
    logLevel: parsed.LOG_LEVEL,
    database: { url: parsed.DATABASE_URL, poolMax: parsed.DATABASE_POOL_MAX },
    jobs: { databaseUrl: parsed.DATABASE_URL, poolMax: parsed.JOBS_POOL_MAX },
    encryptionKey: parsed.ENCRYPTION_KEY,
    workloadTls: mtlsMaterial(parsed, adapters),
    billingAdapters: adapters,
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
    consoleHost: parsed.CONSOLE_HOST,
  };
}
