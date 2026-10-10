import { DATA_COLLECTION_PATTERN, DATA_SCOPE_PATTERN } from '@pilo-platform/http';
import { describe, expect, it } from 'vitest';
import { COLLECTION_KEY_PATTERN } from '../../domain/data.constants.js';

// The data scope grammar (@pilo-platform/http) and the collection keys the data domain accepts
// are one rule (ADR-014 § 5): a collection that can exist always has scopes, and no scope names a
// collection that could never exist.
describe('data scope grammar and collection keys', () => {
  it('are the same rule', () => {
    expect(DATA_COLLECTION_PATTERN.source).toBe(COLLECTION_KEY_PATTERN.source);
    expect(DATA_SCOPE_PATTERN.source).toBe(
      `^data\\.(${COLLECTION_KEY_PATTERN.source.slice(1, -1)})\\.(read|write)$`,
    );
  });
});
