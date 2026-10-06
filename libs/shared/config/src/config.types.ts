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

export interface BillingAdapterConfig {
  url: string;
  secret: string;
}

export interface WorkerConfig {
  nodeEnv: NodeEnv;
  logLevel: LogLevel;
  database: DatabaseConfig;
  jobs: JobsConfig;
  encryptionKey: Buffer;
  // By provider name; a provider absent here has no adapter on this instance.
  billingAdapters: Record<string, BillingAdapterConfig>;
}

export interface ApiConfig extends WorkerConfig {
  port: number;
  adminSecret: string;
  authSecret: string;
  apiDocsEnabled: boolean;
}
