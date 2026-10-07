import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { betterAuthLogger } from './better-auth-logger.js';

const SENTINEL = 'sentinel-better-auth-91d0';

afterEach(() => vi.restoreAllMocks());

describe('Better Auth logs (#70)', () => {
  it('keeps the message, reduces errors and leaves other arguments out', () => {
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
      message: 'Unable to exchange the OAuth code',
      errors: [{ name: 'Error', message: 'details withheld' }],
      omittedArguments: 1,
    });
  });

  it('masks bearer credentials in the message itself', () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    betterAuthLogger().log('warn', `Retrying with Authorization: Bearer ${SENTINEL}`);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(SENTINEL);
  });
});
