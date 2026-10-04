import { randomBytes } from 'node:crypto';

// One application ID strategy for every domain (docs/API.md → IDs):
// `<prefix>_<26 chars>`, ULID layout (48-bit millisecond timestamp + 80 random bits) in
// lowercase Crockford base32, so IDs are unique, URL-safe and sortable by creation time.
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
const PREFIX_PATTERN = /^[a-z]{2,5}$/;

export const ID_PATTERN = /^[a-z]{2,5}_[0-9a-hjkmnp-tv-z]{26}$/;

function encodeTime(milliseconds: number): string {
  let remaining = milliseconds;
  let output = '';
  for (let index = 0; index < 10; index += 1) {
    output = ALPHABET[remaining % 32] + output;
    remaining = Math.floor(remaining / 32);
  }
  return output;
}

export function encodeRandom(length: number): string {
  const bytes = randomBytes(length);
  let output = '';
  for (const byte of bytes) {
    // 256 is a multiple of 32: no modulo bias.
    output += ALPHABET[byte % 32];
  }
  return output;
}

export function generateId(prefix: string, now: number = Date.now()): string {
  if (!PREFIX_PATTERN.test(prefix)) {
    throw new Error(`Invalid ID prefix "${prefix}"`);
  }
  return `${prefix}_${encodeTime(now)}${encodeRandom(16)}`;
}
