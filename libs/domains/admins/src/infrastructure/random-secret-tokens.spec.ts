import { describe, expect, it } from 'vitest';
import { RandomSecretTokens } from './random-secret-tokens.js';

describe('RandomSecretTokens', () => {
  const tokens = new RandomSecretTokens();

  it('generates 256-bit tokens, stored as a digest only', () => {
    const token = tokens.generate();
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(tokens.generate()).not.toBe(token);
    expect(tokens.digest(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(tokens.digest(token)).not.toContain(token);
  });

  it('binds a CSRF token to its session token, revealing nothing of it', () => {
    const session = tokens.generate();
    expect(tokens.csrfOf(session)).toBe(tokens.csrfOf(session));
    expect(tokens.csrfOf(session)).not.toBe(tokens.csrfOf(tokens.generate()));
    expect(tokens.csrfOf(session)).not.toBe(tokens.digest(session));
  });
});
