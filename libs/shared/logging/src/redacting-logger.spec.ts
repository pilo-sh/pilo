import { afterEach, describe, expect, it, vi } from 'vitest';
import { RedactingLogger } from './redacting-logger.js';

const SENTINEL = 'sentinel-logger-41c2';

function queryError(): Error {
  return Object.assign(new Error(`Failed query: select $1\nparams: ${SENTINEL}`), {
    name: 'DrizzleQueryError',
    params: [SENTINEL],
  });
}

// Everything the logger writes, in both formats.
function captured(json: boolean, write: (logger: RedactingLogger) => void): string {
  const lines: string[] = [];
  const capture = (chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  };
  vi.spyOn(process.stdout, 'write').mockImplementation(capture);
  vi.spyOn(process.stderr, 'write').mockImplementation(capture);
  write(new RedactingLogger({ json, logLevels: ['fatal', 'error', 'warn', 'log', 'debug'] }));
  vi.restoreAllMocks();
  return lines.join('');
}

afterEach(() => vi.restoreAllMocks());

describe('RedactingLogger (#70)', () => {
  it.each([true, false])('never writes a secret (json: %s)', (json) => {
    const output = captured(json, (logger) => {
      logger.error({ message: 'Unhandled error', requestId: 'req_1', error: queryError() });
      logger.warn({ authorization: `Bearer ${SENTINEL}`, requestId: 'req_2' });
      // Nest's own exception handling passes a raw message and stack.
      logger.error(queryError().message, queryError().stack, 'ExceptionHandler');
      // Free text: only recognizable shapes are masked (an arbitrary value is not): code never
      // writes a secret into a message in the first place, which safeError guarantees for errors.
      logger.log(`call failed: Authorization: Bearer ${SENTINEL}`);
      logger.fatal(queryError());
    });
    expect(output).not.toContain(SENTINEL);
    expect(output).toContain('req_1');
    expect(output).toContain('req_2');
    expect(output).toContain('DrizzleQueryError');
  });
});
