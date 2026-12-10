import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { TwoFactorCodes } from '../application/identity.types.js';
import { RECOVERY_CODE_COUNT } from '../domain/identity.constants.js';
import {
  PENDING_TOKEN_BYTES,
  PENDING_TOKEN_HASH_PREFIX,
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_GROUP_LENGTH,
  RECOVERY_CODE_HASH_ALGORITHM,
  RECOVERY_CODE_HASH_CONTEXT,
  RECOVERY_CODE_HASH_PREFIX,
  RECOVERY_CODE_LENGTH,
  TOTP_DIGITS,
  TOTP_OTPAUTH_ALGORITHM,
  TOTP_PERIOD_SECONDS,
  TOTP_SECRET_BYTES,
} from './identity.constants.js';
import { base32Decode, base32Encode, totpMatchingStep } from './totp.js';

// What the person types of a recovery code: its characters, whatever the case and the hyphen.
function normalized(recoveryCode: string): string {
  return recoveryCode.replaceAll(/[^A-Za-z0-9]/g, '').toUpperCase();
}

// Secrets, codes and tokens of two-factor authentication (#432), with node:crypto only.
export class NodeTwoFactorCodes implements TwoFactorCodes {
  // `hashKey` keys the hashes of recovery codes (AUTH_SECRET): a copy of the database alone
  // cannot test a guess against them.
  constructor(private readonly hashKey: string) {}

  newSecret(): string {
    return base32Encode(randomBytes(TOTP_SECRET_BYTES));
  }

  // The label is `issuer:account` and the issuer is repeated as a parameter, as authenticator
  // applications expect; a colon in the issuer would end it early.
  otpauthUrl(input: { secret: string; issuer: string; account: string }): string {
    const issuer = input.issuer.replaceAll(':', ' ').trim();
    const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(input.account)}`;
    const parameters = [
      `secret=${input.secret}`,
      `issuer=${encodeURIComponent(issuer)}`,
      `algorithm=${TOTP_OTPAUTH_ALGORITHM}`,
      `digits=${TOTP_DIGITS}`,
      `period=${TOTP_PERIOD_SECONDS}`,
    ];
    return `otpauth://totp/${label}?${parameters.join('&')}`;
  }

  stepOf(secret: string, code: string, now: Date): number | null {
    return totpMatchingStep(base32Decode(secret), code, now);
  }

  // 10 characters of a 32-letter alphabet: 50 bits each, drawn without bias (32 divides 256).
  newRecoveryCodes(): string[] {
    return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
      const characters = [...randomBytes(RECOVERY_CODE_LENGTH)]
        .map((byte) => RECOVERY_CODE_ALPHABET[byte & 31])
        .join('');
      return `${characters.slice(0, RECOVERY_CODE_GROUP_LENGTH)}-${characters.slice(RECOVERY_CODE_GROUP_LENGTH)}`;
    });
  }

  // HMAC-SHA-256 keyed with the instance secret, over the account and the code: fast, which 50
  // random bits allow, useless without the key, and different for the same code on two accounts.
  recoveryCodeHash(accountId: string, recoveryCode: string): string {
    const mac = createHmac(RECOVERY_CODE_HASH_ALGORITHM, this.hashKey)
      .update(`${RECOVERY_CODE_HASH_CONTEXT}\n${accountId}\n${normalized(recoveryCode)}`)
      .digest('hex');
    return `${RECOVERY_CODE_HASH_PREFIX}${mac}`;
  }

  // Every stored hash is compared, each in constant time.
  holds(hashes: readonly string[], hash: string): boolean {
    const given = Buffer.from(hash);
    let found = false;
    for (const stored of hashes) {
      const candidate = Buffer.from(stored);
      if (candidate.length === given.length && timingSafeEqual(candidate, given)) {
        found = true;
      }
    }
    return found;
  }

  newPendingToken(): { token: string; hash: string } {
    const token = randomBytes(PENDING_TOKEN_BYTES).toString('base64url');
    return { token, hash: this.pendingTokenHash(token) };
  }

  // A 256-bit random token needs no key: its digest is stored, like a session token's.
  pendingTokenHash(token: string): string {
    return `${PENDING_TOKEN_HASH_PREFIX}${createHash('sha256').update(token).digest('hex')}`;
  }
}
