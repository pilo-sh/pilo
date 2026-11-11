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

// Exactly one way to authenticate to an adapter, selected explicitly (#99).
export type AdapterSecurity =
  | { mode: 'shared-secret'; secret: string }
  | { mode: 'mtls'; peerIdentity: string };

export interface BillingAdapterConfig {
  url: string;
  security: AdapterSecurity;
}

// Paths of this workload's certificate, private key and trust bundle.
export interface WorkloadTlsConfig {
  certFile: string;
  keyFile: string;
  trustFile: string;
}

export interface WorkerConfig {
  nodeEnv: NodeEnv;
  // The instance's immutable identity (ADR-013 § 3); absent until Control provides it.
  instanceId: string | undefined;
  logLevel: LogLevel;
  database: DatabaseConfig;
  jobs: JobsConfig;
  encryptionKey: Buffer;
  // By provider name; a provider absent here has no adapter on this instance.
  billingAdapters: Record<string, BillingAdapterConfig>;
  // Required by an adapter in `mtls` mode.
  workloadTls: WorkloadTlsConfig | undefined;
}

export interface ApiConfig extends WorkerConfig {
  port: number;
  // Transitional (ADR-013 § 13).
  adminSecret: string | undefined;
  authSecret: string;
  apiDocsEnabled: boolean;
  // Undefined: the console answers on every host.
  consoleHost: string | undefined;
}

export type WorkerEnv = z.output<typeof workerEnvSchema>;
