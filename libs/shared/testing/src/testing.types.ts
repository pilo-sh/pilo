export interface TestPostgres {
  url: string;
  stop(): Promise<void>;
}
