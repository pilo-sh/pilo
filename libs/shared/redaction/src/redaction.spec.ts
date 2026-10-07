import { describe, expect, it } from 'vitest';
import { REDACTED } from './redaction.constants.js';
import { redact, redactText } from './redaction.js';
import { safeError, safeErrorMessage } from './safe-error.js';

const SENTINEL = 'sentinel-7f3a9c';

// What a database driver throws: query and parameters in the message and in properties, the
// PostgreSQL error as its cause with a `detail` echoing values.
function queryError(): Error {
  return Object.assign(
    new Error(`Failed query: insert into api_keys values ($1)\nparams: ${SENTINEL}`),
    {
      name: 'DrizzleQueryError',
      query: `insert ${SENTINEL}`,
      params: [SENTINEL],
      cause: Object.assign(new Error(`duplicate key value ${SENTINEL}`), {
        name: 'DatabaseError',
        code: '23505',
        constraint: 'api_keys_hash_unique',
        table: 'api_keys',
        detail: `Key (hash)=(${SENTINEL}) already exists.`,
      }),
    },
  );
}

class HttpLike extends Error {
  getStatus() {
    return 502;
  }
  getResponse() {
    return { code: 'PROVIDER_UNAVAILABLE' };
  }
}
class FixedMessageError extends Error {}

describe('safeError (#70)', () => {
  it('keeps codes and object names of a database error, never its query, parameters or detail', () => {
    const safe = safeError(queryError());
    expect(JSON.stringify(safe)).not.toContain(SENTINEL);
    expect(safe).toEqual({
      name: 'DrizzleQueryError',
      message: 'details withheld',
      cause: {
        name: 'DatabaseError',
        message: 'details withheld',
        code: '23505',
        constraint: 'api_keys_hash_unique',
        table: 'api_keys',
      },
    });
    expect(safeErrorMessage(queryError())).toBe(
      'DrizzleQueryError: details withheld ← DatabaseError: details withheld (23505, api_keys_hash_unique)',
    );
  });

  it('never trusts an arbitrary message, only HTTP errors and trusted classes', () => {
    expect(safeError(new Error(`token ${SENTINEL}`)).message).toBe('details withheld');
    expect(safeError(new HttpLike('The payment provider failed')).message).toBe(
      'The payment provider failed',
    );
    expect(
      safeError(new FixedMessageError('Fixed'), { trusted: [FixedMessageError] }).message,
    ).toBe('Fixed');
    expect(safeError(`raw ${SENTINEL}`)).toEqual({ name: 'string', message: 'details withheld' });
  });

  it('keeps stack frames on request, never the first line repeating the message', () => {
    const safe = safeError(queryError(), { withStack: true });
    expect(safe.stack).toMatch(/^\s+at /);
    expect(safe.stack).not.toContain(SENTINEL);
  });

  it('refuses codes and names that are not short identifiers', () => {
    const odd = Object.assign(new Error('x'), { code: `bad code ${SENTINEL}`, constraint: 'a b' });
    expect(JSON.stringify(safeError(odd))).not.toContain(SENTINEL);
    expect(safeError(odd)).toEqual({ name: 'Error', message: 'details withheld' });
  });

  it('holds no reference to the original error or its causes', () => {
    const safe = safeError(queryError());
    expect(safe).not.toBeInstanceOf(Error);
    expect(safe.cause).not.toBeInstanceOf(Error);
  });
});

describe('redact (#70)', () => {
  it('masks sensitive keys at any depth and in any case, keeping useful identifiers', () => {
    const masked = redact({
      requestId: 'req_1',
      tokenId: 'tok_1',
      providerConfigurationId: 'stripe-a',
      action: 'POST /v1/admin/api-keys',
      code: 'INSUFFICIENT_SCOPE',
      headers: {
        Authorization: `Bearer ${SENTINEL}`,
        'X-Session-Token': SENTINEL,
        COOKIE: SENTINEL,
        'x-request-id': 'req_1',
      },
      nested: [{ credentials: { apiSecret: SENTINEL }, client_secret: SENTINEL }],
      checkout: { checkoutUrl: `https://pay.example/${SENTINEL}`, id: 'chk_1' },
      password: SENTINEL,
    });
    expect(JSON.stringify(masked)).not.toContain(SENTINEL);
    expect(masked).toMatchObject({
      requestId: 'req_1',
      tokenId: 'tok_1',
      providerConfigurationId: 'stripe-a',
      action: 'POST /v1/admin/api-keys',
      code: 'INSUFFICIENT_SCOPE',
      headers: { Authorization: REDACTED, 'x-request-id': 'req_1' },
      checkout: { id: 'chk_1' },
    });
  });

  it('reduces errors anywhere in the value to safe errors', () => {
    const masked = redact({ message: 'failed', error: queryError(), list: [queryError()] });
    expect(JSON.stringify(masked)).not.toContain(SENTINEL);
    expect(masked).toMatchObject({ message: 'failed', error: { name: 'DrizzleQueryError' } });
  });

  it('masks bearer credentials and query dumps in free text', () => {
    expect(redactText(`call failed: Authorization: Bearer ${SENTINEL}`)).not.toContain(SENTINEL);
    expect(redactText(`boom: Failed query: select 1\nparams: ${SENTINEL}`)).toBe(
      'boom: Failed query: [REDACTED]',
    );
  });

  it('survives cycles and deep values', () => {
    const cycle: Record<string, unknown> = { name: 'a' };
    cycle['self'] = cycle;
    expect(redact(cycle)).toEqual({ name: 'a', self: REDACTED });
  });
});
