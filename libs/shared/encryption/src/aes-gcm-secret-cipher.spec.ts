import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AesGcmSecretCipher } from './aes-gcm-secret-cipher.js';
import { SecretDecryptionError } from './encryption.errors.js';

const cipher = new AesGcmSecretCipher(randomBytes(32));

describe('AesGcmSecretCipher', () => {
  it('round-trips a secret without storing it in clear', () => {
    const encrypted = cipher.encrypt('smtp-password');
    expect(encrypted).toMatch(/^enc:v1:/);
    expect(encrypted).not.toContain('smtp-password');
    expect(cipher.decrypt(encrypted)).toBe('smtp-password');
  });

  it('uses a fresh IV for every encryption', () => {
    expect(cipher.encrypt('same')).not.toBe(cipher.encrypt('same'));
  });

  it('rejects tampered ciphertexts and other keys', () => {
    const encrypted = cipher.encrypt('secret');
    const parts = encrypted.split(':');
    parts[4] = Buffer.from('tampered').toString('base64url');
    expect(() => cipher.decrypt(parts.join(':'))).toThrow(SecretDecryptionError);
    expect(() => new AesGcmSecretCipher(randomBytes(32)).decrypt(encrypted)).toThrow(
      SecretDecryptionError,
    );
    expect(() => cipher.decrypt('not-encrypted')).toThrow(SecretDecryptionError);
  });

  it('requires a 32-byte key', () => {
    expect(() => new AesGcmSecretCipher(randomBytes(16))).toThrow();
  });
});
