import {
  METADATA_KEY_PATTERN,
  METADATA_KEYS_MAX,
  METADATA_VALUE_MAX_LENGTH,
} from './catalog.constants.js';
import type { Metadata } from './catalog.types.js';
import { CatalogInvalidError } from './errors.js';

// A product's or a price's metadata, checked against its limits; a copy, never the caller's.
export function assertMetadata(metadata: Metadata): Metadata {
  const entries = Object.entries(metadata);
  if (entries.length > METADATA_KEYS_MAX) {
    throw new CatalogInvalidError(`metadata holds at most ${METADATA_KEYS_MAX} keys`);
  }
  for (const [key, value] of entries) {
    if (!METADATA_KEY_PATTERN.test(key)) {
      throw new CatalogInvalidError('metadata keys are 1 to 40 letters, digits, `_`, `.` or `-`');
    }
    if (typeof value !== 'string' || value.length > METADATA_VALUE_MAX_LENGTH) {
      throw new CatalogInvalidError(
        `metadata values are strings of ${METADATA_VALUE_MAX_LENGTH} characters at most`,
      );
    }
  }
  return Object.fromEntries(entries);
}
