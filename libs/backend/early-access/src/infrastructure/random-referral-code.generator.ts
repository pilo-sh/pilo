import { encodeRandom } from '@pilo-platform/ids';
import type { ReferralCodeGenerator } from '../application/ports.js';

// 8 Crockford base32 chars: 40 random bits. Collisions are caught by the unique constraint and
// retried by the use case.
export class RandomReferralCodeGenerator implements ReferralCodeGenerator {
  generate(): string {
    return encodeRandom(8);
  }
}
