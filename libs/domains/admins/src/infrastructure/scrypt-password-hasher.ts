import { randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from 'node:crypto';
import type { PasswordHasher } from '../application/admins.types.js';
import {
  SCRYPT_DECOY_SALT,
  SCRYPT_HASH_PREFIX,
  SCRYPT_KEY_LENGTH,
  SCRYPT_PARAMETERS,
  SCRYPT_SALT_BYTES,
} from './admins.constants.js';

function derive(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, SCRYPT_KEY_LENGTH, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

// `scrypt$N$r$p$salt$key`, salt and key in base64url: the parameters travel with the hash.
export class ScryptPasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(SCRYPT_SALT_BYTES);
    const { N, r, p } = SCRYPT_PARAMETERS;
    const key = await derive(password, salt, SCRYPT_PARAMETERS);
    return [
      SCRYPT_HASH_PREFIX,
      N,
      r,
      p,
      salt.toString('base64url'),
      key.toString('base64url'),
    ].join('$');
  }

  async verify(password: string, hash: string): Promise<boolean> {
    const [prefix, n, r, p, salt, key] = hash.split('$');
    if (prefix !== SCRYPT_HASH_PREFIX || !salt || !key) {
      return false;
    }
    const expected = Buffer.from(key, 'base64url');
    const actual = await derive(password, Buffer.from(salt, 'base64url'), {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: SCRYPT_PARAMETERS.maxmem,
    });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  async verifyNothing(password: string): Promise<void> {
    await derive(password, SCRYPT_DECOY_SALT, SCRYPT_PARAMETERS);
  }
}
