import type { z } from 'zod';
import type { INSTANCE_MODES } from './config.constants.js';
import type { workerEnvSchema } from './config.schemas.js';

export type NodeEnv = 'development' | 'test' | 'production';

export type LogLevel = 'fatal' | 'error' | 'warn' | 'log' | 'debug' | 'verbose';

export interface DatabaseConfig {
  url: string;
  poolMax: number;
}

export interface JobsConfig {
  databaseUrl: string;
  poolMax: number;
}

// Who runs the instance (ADR-022 § 8). `self-hosted`: its own admins, who sign in with a password
// and manage the instance itself. `operated`: an operator serves several applications from it,
// through the operator API; the people who sign in are developers who manage an application.
export type InstanceMode = (typeof INSTANCE_MODES)[number];

export interface WorkerConfig {
  nodeEnv: NodeEnv;
  // Read once, here: nothing else derives it from the environment. The API has it from its
  // operator key; the worker, which holds no key, from INSTANCE_MODE (docs/DEPLOY.md).
  instanceMode: InstanceMode;
  // The instance's immutable identity (ADR-013 § 3); absent until the operator sets it.
  instanceId: string | undefined;
  logLevel: LogLevel;
  database: DatabaseConfig;
  jobs: JobsConfig;
  encryptionKey: Buffer;
}

// The worker process's own configuration.
export interface WorkerProcessConfig extends WorkerConfig {
  // Undefined: the worker serves no HTTP at all.
  healthPort: number | undefined;
}

export interface ApiConfig extends WorkerConfig {
  port: number;
  // Transitional (ADR-013 § 13).
  adminSecret: string | undefined;
  // Defined on an operated instance only: without it the operator API does not exist (ADR-022 § 5).
  operatorApiKey: string | undefined;
  authSecret: string;
  apiDocsEnabled: boolean;
  // Undefined: the console answers on every host.
  consoleHost: string | undefined;
  // Defined on an operated instance only: without it the console has no cloud mode.
  consolePlatformUrl: string | undefined;
  // Undefined: the first run accepts only the token written to the logs (#318). Never defined on
  // an operated instance, which has no first run.
  setupToken: string | undefined;
}

export type WorkerEnv = z.output<typeof workerEnvSchema>;
