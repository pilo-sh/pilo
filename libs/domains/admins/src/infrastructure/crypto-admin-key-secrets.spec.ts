import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CryptoAdminKeySecrets } from './crypto-admin-key-secrets.js';

describe('CryptoAdminKeySecrets (ADR-024 § 2)', () => {
  const secrets = new CryptoAdminKeySecrets();

  it('generates pak_ secrets of 200 random bits, with a visible prefix and a SHA-256 hash', () => {
    const { secret, prefix, hash } = secrets.generate();
    expect(secret).toMatch(/^pak_[0-9a-hjkmnp-tv-z]{40}$/);
    expect(prefix).toBe(secret.slice(0, 12));
    expect(hash).toBe(createHash('sha256').update(secret).digest('hex'));
    expect(secrets.generate().secret).not.toBe(secret);
  });

  it('matches a secret to its hash only, whatever the other input', () => {
    const { secret, hash } = secrets.generate();
    expect(secrets.matches(secret, hash)).toBe(true);
    expect(secrets.matches(`${secret}x`, hash)).toBe(false);
    expect(
      secrets.matches(
        secret,
        hash.replace(/^./, (first) => (first === '0' ? '1' : '0')),
      ),
    ).toBe(false);
    // A stored value of another length or not hexadecimal never throws: it does not match.
    expect(secrets.matches(secret, 'not-hex')).toBe(false);
    expect(secrets.matches(secret, '')).toBe(false);
  });
});
