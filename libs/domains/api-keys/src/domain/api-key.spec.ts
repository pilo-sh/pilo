import { describe, expect, it } from 'vitest';
import { ApiKey } from './api-key.js';
import { ApiKeyInvalidError } from './errors.js';

const now = new Date('2026-10-01T10:00:00Z');
const later = new Date('2026-10-02T10:00:00Z');
const input = {
  id: 'key_01',
  name: ' Pilo BFF ',
  prefix: 'sk_abcd1234',
  hash: 'h',
  scopes: ['users.act', 'projects.read', 'users.act'],
  now,
};

describe('ApiKey', () => {
  it('is created active with a trimmed name', () => {
    const key = ApiKey.create(input);
    expect(key.isActive).toBe(true);
    expect(key.toState()).toEqual({
      id: 'key_01',
      name: 'Pilo BFF',
      prefix: 'sk_abcd1234',
      hash: 'h',
      scopes: ['users.act', 'projects.read'],
      createdAt: now,
      expiresAt: null,
      lastUsedAt: null,
      revokedAt: null,
    });
  });

  it('requires a name', () => {
    expect(() => ApiKey.create({ ...input, name: ' ' })).toThrow(ApiKeyInvalidError);
    expect(() => ApiKey.create({ ...input, name: 'x'.repeat(101) })).toThrow(ApiKeyInvalidError);
  });

  it('requires at least one scope and a future expiry', () => {
    expect(() => ApiKey.create({ ...input, scopes: [] })).toThrow(ApiKeyInvalidError);
    expect(() => ApiKey.create({ ...input, scopes: [''] })).toThrow(ApiKeyInvalidError);
    expect(() => ApiKey.create({ ...input, expiresAt: now })).toThrow(ApiKeyInvalidError);
  });

  it('allows its explicit scopes only: no scope means none, never all', () => {
    const key = ApiKey.create(input);
    expect(key.allows('projects.read')).toBe(true);
    expect(key.allows('projects.write')).toBe(false);
    const empty = ApiKey.restore({ ...key.toState(), scopes: [] });
    expect(empty.allows('projects.read')).toBe(false);
  });

  it('is usable until it expires or is revoked', () => {
    const key = ApiKey.create({ ...input, expiresAt: later });
    expect(key.isUsableAt(now)).toBe(true);
    expect(key.isUsableAt(later)).toBe(false);
    const revoked = ApiKey.create(input);
    revoked.revoke(now);
    expect(revoked.isUsableAt(now)).toBe(false);
  });

  it('keeps the first revocation date', () => {
    const key = ApiKey.create(input);
    key.revoke(now);
    key.revoke(later);
    expect(key.isActive).toBe(false);
    expect(key.toState().revokedAt).toEqual(now);
  });
});
