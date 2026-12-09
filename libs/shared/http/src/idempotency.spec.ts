import { describe, expect, it } from 'vitest';
import { HttpError } from './http-error.js';
import { idempotencyKeyOf } from './idempotency.js';

const refusal = (header: string | undefined, body: string | undefined) => {
  try {
    idempotencyKeyOf(header, body, 'idempotencyKey', 10);
  } catch (error) {
    return error;
  }
  return undefined;
};

describe('the idempotency key of a request', () => {
  it('is read from the header, from the body, or from both when they are equal', () => {
    expect(idempotencyKeyOf('op_1', undefined, 'idempotencyKey', 10)).toBe('op_1');
    expect(idempotencyKeyOf(undefined, 'op_1', 'idempotencyKey', 10)).toBe('op_1');
    expect(idempotencyKeyOf('op_1', 'op_1', 'idempotencyKey', 10)).toBe('op_1');
  });

  it('refuses two different keys, none at all, and a header out of bounds', () => {
    for (const [header, body] of [
      ['op_1', 'op_2'],
      [undefined, undefined],
      ['', undefined],
      ['x'.repeat(11), undefined],
    ] as const) {
      const error = refusal(header, body);
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).getStatus()).toBe(400);
      expect((error as HttpError).code).toBe('INVALID_REQUEST');
      expect((error as HttpError).details).toMatchObject({ fields: [{ path: 'idempotencyKey' }] });
    }
  });
});
