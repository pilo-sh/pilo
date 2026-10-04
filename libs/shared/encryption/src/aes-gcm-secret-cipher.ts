import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  CIPHER_ALGORITHM,
  CIPHER_IV_LENGTH,
  CIPHER_KEY_LENGTH,
  CIPHER_TAG_LENGTH,
  CIPHERTEXT_PREFIX,
  CIPHERTEXT_SEPARATOR,
  CIPHERTEXT_VERSION,
} from './encryption.constants.js';
import { SecretDecryptionError } from './encryption.errors.js';
import type { SecretCipher } from './encryption.types.js';

// AES-256-GCM: authenticated encryption, a fresh random IV per secret.
export class AesGcmSecretCipher implements SecretCipher {
  constructor(private readonly key: Buffer) {
    if (key.length !== CIPHER_KEY_LENGTH) {
      throw new Error(`The encryption key must be ${CIPHER_KEY_LENGTH} bytes long`);
    }
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(CIPHER_IV_LENGTH);
    const cipher = createCipheriv(CIPHER_ALGORITHM, this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [
      CIPHERTEXT_PREFIX,
      CIPHERTEXT_VERSION,
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      encrypted.toString('base64url'),
    ].join(CIPHERTEXT_SEPARATOR);
  }

  decrypt(ciphertext: string): string {
    const [prefix, version, iv, tag, encrypted] = ciphertext.split(CIPHERTEXT_SEPARATOR);
    if (
      prefix !== CIPHERTEXT_PREFIX ||
      version !== CIPHERTEXT_VERSION ||
      iv === undefined ||
      tag === undefined ||
      encrypted === undefined
    ) {
      throw new SecretDecryptionError();
    }
    try {
      const decipher = createDecipheriv(CIPHER_ALGORITHM, this.key, Buffer.from(iv, 'base64url'), {
        authTagLength: CIPHER_TAG_LENGTH,
      });
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(encrypted, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new SecretDecryptionError();
    }
  }
}
