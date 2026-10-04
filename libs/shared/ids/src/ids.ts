import { randomBytes } from 'node:crypto';
import {
  ID_ALPHABET,
  ID_PREFIX_PATTERN,
  ID_RANDOM_LENGTH,
  ID_TIME_LENGTH,
} from './ids.constants.js';

// One application ID strategy for every domain (docs/API.md → IDs):
// `<prefix>_<26 chars>`, ULID layout (48-bit millisecond timestamp + 80 random bits) in
// lowercase Crockford base32, so IDs are unique, URL-safe and sortable by creation time.

function encodeTime(milliseconds: number): string {
  let remaining = milliseconds;
  let output = '';
  for (let index = 0; index < ID_TIME_LENGTH; index += 1) {
    output = ID_ALPHABET[remaining % ID_ALPHABET.length] + output;
    remaining = Math.floor(remaining / ID_ALPHABET.length);
  }
  return output;
}

export function encodeRandom(length: number): string {
  const bytes = randomBytes(length);
  let output = '';
  for (const byte of bytes) {
    // 256 is a multiple of 32: no modulo bias.
    output += ID_ALPHABET[byte % ID_ALPHABET.length];
  }
  return output;
}

export function generateId(prefix: string, now: number = Date.now()): string {
  if (!ID_PREFIX_PATTERN.test(prefix)) {
    throw new Error(`Invalid ID prefix "${prefix}"`);
  }
  return `${prefix}_${encodeTime(now)}${encodeRandom(ID_RANDOM_LENGTH)}`;
}
