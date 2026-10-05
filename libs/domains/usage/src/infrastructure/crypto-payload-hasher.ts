import { createHash } from 'node:crypto';
import type { PayloadHasher } from '../application/usage.types.js';
import { PAYLOAD_HASH_ALGORITHM } from './usage.constants.js';

// Canonical JSON (sorted keys at every level), so that the same content always gives the
// same hash whatever its key order.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .toSorted(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }
  return value;
}

export class CryptoPayloadHasher implements PayloadHasher {
  hash(value: unknown): string {
    return createHash(PAYLOAD_HASH_ALGORITHM)
      .update(JSON.stringify(canonical(value)))
      .digest('hex');
  }
}
