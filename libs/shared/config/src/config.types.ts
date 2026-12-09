import type { z } from 'zod';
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

export interface WorkerConfig {
  nodeEnv: NodeEnv;
  // The instance's immutable identity (ADR-013 § 3); absent until Control provides it.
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
  // Undefined: the instance has no operator API (ADR-022 § 5).
  operatorApiKey: string | undefined;
  authSecret: string;
  apiDocsEnabled: boolean;
  // Undefined: the console answers on every host.
  consoleHost: string | undefined;
  // Undefined: the console signs in on its own page.
  consoleSignInUrl: string | undefined;
  // Undefined: the first run accepts only the token written to the logs (#318).
  setupToken: string | undefined;
}

export type WorkerEnv = z.output<typeof workerEnvSchema>;
