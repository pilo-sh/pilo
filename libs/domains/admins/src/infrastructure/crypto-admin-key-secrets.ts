import { createHash, timingSafeEqual } from 'node:crypto';
import { encodeRandom } from '@pilo/ids';
import type { AdminKeySecrets, GeneratedAdminKeySecret } from '../application/admins.types.js';
import {
  ADMIN_KEY_RANDOM_LENGTH,
  ADMIN_KEY_SECRET_PREFIX,
  ADMIN_KEY_VISIBLE_LENGTH,
} from '../domain/admins.constants.js';
import { ADMIN_KEY_HASH_ALGORITHM } from './admins.constants.js';

// The format of a runtime API key under a prefix of its own (ADR-024 § 2): 40 random Crockford
// base32 characters, 200 bits, so a fast hash is enough and no brute force is feasible.
export class CryptoAdminKeySecrets implements AdminKeySecrets {
  generate(): GeneratedAdminKeySecret {
    const secret = `${ADMIN_KEY_SECRET_PREFIX}${encodeRandom(ADMIN_KEY_RANDOM_LENGTH)}`;
    return { secret, prefix: secret.slice(0, ADMIN_KEY_VISIBLE_LENGTH), hash: this.hash(secret) };
  }

  hash(secret: string): string {
    return createHash(ADMIN_KEY_HASH_ALGORITHM).update(secret).digest('hex');
  }

  // Fixed-length digests on both sides: the comparison takes the same time whatever the input.
  matches(secret: string, hash: string): boolean {
    const presented = Buffer.from(this.hash(secret), 'hex');
    const stored = Buffer.from(hash, 'hex');
    return presented.length === stored.length && timingSafeEqual(presented, stored);
  }
}
