import { inject } from 'vitest';
import type { TestMailpit } from './testing.types.js';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
    mailpit: TestMailpit;
  }
}

// URL of the disposable PostgreSQL started once per integration run (vitest.integration-setup.ts),
// with every migration applied, pg-boss schema included.
export function testDatabaseUrl(): string {
  return inject('databaseUrl');
}

// Test SMTP server started once per integration run.
export function testMailpit(): TestMailpit {
  return inject('mailpit');
}
