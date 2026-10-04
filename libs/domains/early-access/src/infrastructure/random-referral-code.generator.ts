import { encodeRandom } from '@pilo-platform/ids';
import type { ReferralCodeGenerator } from '../application/early-access.types.js';
import { REFERRAL_CODE_LENGTH } from '../domain/early-access.constants.js';

// 8 Crockford base32 chars: 40 random bits. Collisions are caught by the unique constraint and
// retried by the use case.
export class RandomReferralCodeGenerator implements ReferralCodeGenerator {
  generate(): string {
    return encodeRandom(REFERRAL_CODE_LENGTH);
  }
}
