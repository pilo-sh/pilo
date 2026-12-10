import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BASE32_ALPHABET,
  TOTP_ALGORITHM,
  TOTP_DIGITS,
  TOTP_DRIFT_STEPS,
  TOTP_PERIOD_SECONDS,
} from './identity.constants.js';

// Time-based one-time passwords (RFC 6238 over RFC 4226), as authenticator applications compute
// them: HMAC-SHA1, 6 digits, 30-second steps. Written with node:crypto only (#432).

// RFC 4648 base32 without padding: how authenticator applications take a secret.
export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let encoded = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      encoded += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return bits > 0 ? encoded + BASE32_ALPHABET[(value << (5 - bits)) & 31] : encoded;
}

export function base32Decode(encoded: string): Buffer {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const character of encoded.replaceAll('=', '').toUpperCase()) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index === -1) {
      throw new Error('Not a base32 secret');
    }
    value = ((value << 5) | index) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

// The time step an instant falls in.
export function totpStep(now: Date): number {
  return Math.floor(now.getTime() / 1000 / TOTP_PERIOD_SECONDS);
}

// The code of one time step (RFC 4226 § 5.3: dynamic truncation of the HMAC of the counter).
export function totpCode(key: Uint8Array, step: number, digits: number = TOTP_DIGITS): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac(TOTP_ALGORITHM, key).update(counter).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const binary = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

// The step a code is for, among the previous, the current and the next one (clock drift); null
// when it is none of them. Every candidate is compared, each in constant time, so the answer's
// timing tells neither which step matched nor how many digits were right.
export function totpMatchingStep(key: Uint8Array, code: string, now: Date): number | null {
  const given = Buffer.from(code);
  const current = totpStep(now);
  let matched: number | null = null;
  for (let drift = -TOTP_DRIFT_STEPS; drift <= TOTP_DRIFT_STEPS; drift += 1) {
    const expected = Buffer.from(totpCode(key, current + drift));
    if (given.length === expected.length && timingSafeEqual(given, expected)) {
      matched = current + drift;
    }
  }
  return matched;
}
