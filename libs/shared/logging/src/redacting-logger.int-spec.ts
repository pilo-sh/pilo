import { sql } from 'drizzle-orm';
import { createDatabaseConnection } from '@pilo-platform/database';
import { safeError } from '@pilo-platform/redaction';
import { testDatabaseUrl } from '@pilo-platform/testing';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { RedactingLogger } from './redacting-logger.js';

const SENTINEL = 'sentinel-drizzle-6d21';

// A real query error, as Drizzle and PostgreSQL produce it (#70).
describe('a real database error', () => {
  const { pool, db } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 1 });
  afterAll(() => pool.end());

  it('carries the parameter in its message, properties and cause, and none of it is written', async () => {
    const error = await db.execute(sql`select ${SENTINEL}::int`).catch((caught: unknown) => caught);
    // The raw error does hold the value: this is what must never leave the process.
    expect(String((error as Error).message)).toContain(SENTINEL);

    const safe = safeError(error, { withStack: true });
    expect(JSON.stringify(safe)).not.toContain(SENTINEL);
    expect(safe.cause).toMatchObject({ code: '22P02' });

    const lines: string[] = [];
    const capture = (chunk: unknown) => {
      lines.push(String(chunk));
      return true;
    };
    vi.spyOn(process.stdout, 'write').mockImplementation(capture);
    vi.spyOn(process.stderr, 'write').mockImplementation(capture);
    const logger = new RedactingLogger({ json: true });
    logger.error({ message: 'Unhandled error', requestId: 'req_9', error });
    logger.error((error as Error).message, (error as Error).stack, 'ExceptionHandler');
    logger.fatal(error);
    vi.restoreAllMocks();
    const output = lines.join('');
    expect(output).not.toContain(SENTINEL);
    expect(output).toContain('req_9');
    expect(output).toContain('22P02');
  });
});
