import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { betterAuthLogger } from './better-auth-logger.js';
import { SESSION_GATE } from './identity.constants.js';

const SENTINEL = 'sentinel-better-auth-91d0';

afterEach(() => vi.restoreAllMocks());

describe('Better Auth logs (#70)', () => {
  it('writes a fixed message, the level, safe errors and the count of other arguments', () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const providerError = Object.assign(new Error(`invalid_client ${SENTINEL}`), {
      response: { access_token: SENTINEL },
    });
    betterAuthLogger().log('error', 'Unable to exchange the OAuth code', providerError, {
      client_secret: SENTINEL,
      code: SENTINEL,
    });
    const [entry] = error.mock.calls[0] ?? [];
    expect(JSON.stringify(entry)).not.toContain(SENTINEL);
    expect(entry).toEqual({
      message: 'Better Auth error',
      level: 'error',
      errors: [{ name: 'Error', message: 'details withheld' }],
      omittedArguments: 1,
    });
  });

  it("never writes Better Auth's own text, even an arbitrary value without any known shape", () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    betterAuthLogger().log('warn', `Account ${SENTINEL} could not be linked to user ${SENTINEL}`);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(SENTINEL);
    expect(warn.mock.calls[0]?.[0]).toEqual({ message: 'Better Auth warning', level: 'warn' });
  });

  it('writes at debug level what Better Auth reports of a session the two-factor gate refused (#432)', () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const debug = vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    const log = betterAuthLogger().log;
    // The gate is open and refused nothing: an error stays an error.
    SESSION_GATE.run({}, () => log('error', 'Failed to create session'));
    expect(error).toHaveBeenCalledTimes(1);
    expect(debug).not.toHaveBeenCalled();

    SESSION_GATE.run({ refusedFor: 'usr_1' }, () => log('error', 'Failed to create session'));
    expect(error).toHaveBeenCalledTimes(1);
    expect(debug.mock.calls).toEqual([[{ message: 'Better Auth error', level: 'error' }]]);
  });
});
