import { describe, expect, it } from 'vitest';
import { ApiKey } from './api-key.js';
import { ApiKeyInvalidError } from './errors.js';

const now = new Date('2026-10-01T10:00:00Z');
const later = new Date('2026-10-02T10:00:00Z');
const input = { id: 'key_01', name: ' Pilo BFF ', prefix: 'sk_abcd1234', hash: 'h', now };

describe('ApiKey', () => {
  it('is created active with a trimmed name', () => {
    const key = ApiKey.create(input);
    expect(key.isActive).toBe(true);
    expect(key.toState()).toEqual({
      id: 'key_01',
      name: 'Pilo BFF',
      prefix: 'sk_abcd1234',
      hash: 'h',
      createdAt: now,
      lastUsedAt: null,
      revokedAt: null,
    });
  });

  it('requires a name', () => {
    expect(() => ApiKey.create({ ...input, name: ' ' })).toThrow(ApiKeyInvalidError);
    expect(() => ApiKey.create({ ...input, name: 'x'.repeat(101) })).toThrow(ApiKeyInvalidError);
  });

  it('keeps the first revocation date', () => {
    const key = ApiKey.create(input);
    key.revoke(now);
    key.revoke(later);
    expect(key.isActive).toBe(false);
    expect(key.toState().revokedAt).toEqual(now);
  });
});
