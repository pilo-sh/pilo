import { testDatabaseUrl } from '@pilo/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { runInApplication } from './application-scope.js';
import { createDatabaseConnection } from './database.js';
import { TENANT_SETTINGS } from './database.constants.js';

// The pool sets the application of the current scope on every connection it hands out (#324).
describe('application scope', () => {
  // One connection: every use below reuses it, so nothing may leak from one use to the next.
  const { pool, db } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 1 });
  const OTHER = 'app_70000000000000000000000000';
  const setting = async (): Promise<string> => {
    const { rows } = await pool.query<{ value: string }>(
      `select current_setting('${TENANT_SETTINGS.applicationId}', true) as value`,
    );
    return rows[0]?.value ?? '';
  };

  afterAll(async () => {
    await pool.end();
  });

  it('sets the scope’s application on pool queries, and clears it outside any scope', async () => {
    expect(await runInApplication(OTHER, setting)).toBe(OTHER);
    expect(await setting()).toBe('');
    expect(await runInApplication(OTHER, setting)).toBe(OTHER);
    expect(await runInApplication('app_80000000000000000000000000', setting)).toBe(
      'app_80000000000000000000000000',
    );
  });

  it('holds for a whole transaction, and does not outlive its scope', async () => {
    const inside = await runInApplication(OTHER, () =>
      db.transaction(async (tx) => {
        const { rows } = await tx.execute<{ value: string }>(
          `select current_setting('${TENANT_SETTINGS.applicationId}', true) as value`,
        );
        return rows[0]?.value;
      }),
    );
    expect(inside).toBe(OTHER);
    expect(await setting()).toBe('');
  });

  it('keeps concurrent scopes apart', async () => {
    const { pool: wide } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 4 });
    try {
      const read = (applicationId: string) =>
        runInApplication(applicationId, async () => {
          const { rows } = await wide.query<{ value: string }>(
            `select pg_sleep(0.05), current_setting('${TENANT_SETTINGS.applicationId}', true) as value`,
          );
          return rows[0]?.value;
        });
      const ids = Array.from({ length: 12 }, (_, i) => `app_${String(i).padStart(26, '0')}`);
      expect(await Promise.all(ids.map(read))).toEqual(ids);
    } finally {
      await wide.end();
    }
  });
});
