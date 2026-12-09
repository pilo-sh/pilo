import { afterEach, describe, expect, it, vi } from 'vitest';
import { runProcess } from './process-errors.js';

const SENTINEL = 'sentinel-bootstrap-2a7d';

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

describe('runProcess (#70)', () => {
  it('fails the process on a failed start, logging a safe error only', async () => {
    const lines: string[] = [];
    const capture = (chunk: unknown) => {
      lines.push(String(chunk));
      return true;
    };
    vi.spyOn(process.stdout, 'write').mockImplementation(capture);
    vi.spyOn(process.stderr, 'write').mockImplementation(capture);
    const on = vi.spyOn(process, 'on').mockImplementation(() => process);
    await runProcess('Test', async () => {
      throw Object.assign(new Error(`Failed query: select\nparams: ${SENTINEL}`), {
        params: [SENTINEL],
        cause: new Error(SENTINEL),
      });
    });
    expect(process.exitCode).toBe(1);
    const output = lines.join('');
    expect(output).toContain('Startup failed');
    expect(output).not.toContain(SENTINEL);
    // Unhandled rejections and exceptions are taken over the same way.
    expect(on.mock.calls.map(([event]) => event)).toEqual([
      'unhandledRejection',
      'uncaughtException',
    ]);
  });

  it('says why a start was refused, for the errors a process declares explained (#401)', async () => {
    class Refused extends Error {}
    const lines: string[] = [];
    const capture = (chunk: unknown) => {
      lines.push(String(chunk));
      return true;
    };
    vi.spyOn(process.stdout, 'write').mockImplementation(capture);
    vi.spyOn(process.stderr, 'write').mockImplementation(capture);
    vi.spyOn(process, 'on').mockImplementation(() => process);
    const refuse = async () => {
      throw new Refused('set INSTANCE_MODE=operated on the worker');
    };
    await runProcess('Test', refuse, [Refused]);
    expect(process.exitCode).toBe(1);
    expect(lines.join('')).toContain('set INSTANCE_MODE=operated on the worker');

    // Any other class keeps its message withheld.
    lines.length = 0;
    await runProcess('Test', refuse);
    expect(lines.join('')).not.toContain('INSTANCE_MODE');
  });
});
