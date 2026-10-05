import {
  DIMENSION_KEY_PATTERN,
  DIMENSION_VALUE_MAX_LENGTH,
  MAX_DIMENSIONS,
} from './usage.constants.js';
import type { Dimensions } from './usage.types.js';
import { UsageInvalidError } from './errors.js';

// Free key/value pairs (provider, model…), meaningless to Platform: they select rating rules
// and feed reporting.
export function assertDimensions(dimensions: Dimensions): Dimensions {
  const entries = Object.entries(dimensions);
  if (entries.length > MAX_DIMENSIONS) {
    throw new UsageInvalidError(`At most ${MAX_DIMENSIONS} dimensions`);
  }
  for (const [key, value] of entries) {
    if (!DIMENSION_KEY_PATTERN.test(key)) {
      throw new UsageInvalidError(`Invalid dimension key "${key}"`);
    }
    if (
      typeof value !== 'string' ||
      value.length === 0 ||
      value.length > DIMENSION_VALUE_MAX_LENGTH
    ) {
      throw new UsageInvalidError(
        `Dimension "${key}" is a text of 1 to ${DIMENSION_VALUE_MAX_LENGTH} characters`,
      );
    }
  }
  return Object.fromEntries(entries.toSorted(([a], [b]) => a.localeCompare(b)));
}
