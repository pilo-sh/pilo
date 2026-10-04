export type NodeEnv = 'development' | 'test' | 'production';

export type LogLevel = 'fatal' | 'error' | 'warn' | 'log' | 'debug' | 'verbose';

export interface DatabaseConfig {
  url: string;
  poolMax: number;
}

export interface ApiConfig {
  nodeEnv: NodeEnv;
  port: number;
  logLevel: LogLevel;
  database: DatabaseConfig;
  bffServiceToken: string;
  apiDocsEnabled: boolean;
}
