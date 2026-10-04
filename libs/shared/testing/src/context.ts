import { inject } from 'vitest';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

// URL of the disposable PostgreSQL started once per integration run (vitest.integration-setup.ts),
// with every migration applied.
export function testDatabaseUrl(): string {
  return inject('databaseUrl');
}
