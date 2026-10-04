import { describe, expect, it } from 'vitest';
import {
  CONSTANTS_FILE_PATTERN,
  SOURCE_ROOTS,
  TEST_FILE_PATTERN,
  TOP_LEVEL_CONST_PATTERN,
  TOP_LEVEL_TYPE_PATTERN,
  TYPES_FILE_PATTERN,
} from './architecture.constants.js';
import { sources } from './sources.js';

// Readability conventions (docs/DEVELOPMENT.md → Code conventions): types and constants live
// in dedicated files instead of being mixed with code. Tests may keep local fixtures.
const files = SOURCE_ROOTS.flatMap((root) => sources(root)).filter(
  (file) => file.path.includes('/src/') && !TEST_FILE_PATTERN.test(file.path),
);

describe('code conventions', () => {
  it('finds the sources', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('declares interfaces and types only in *.types.ts files', () => {
    expect(
      files
        .filter((file) => !TYPES_FILE_PATTERN.test(file.path))
        .filter((file) => TOP_LEVEL_TYPE_PATTERN.test(file.content))
        .map((file) => file.path),
    ).toEqual([]);
  });

  it('declares constants only in *.constants.ts, *.schemas.ts or *.schema.ts files', () => {
    expect(
      files
        .filter((file) => !CONSTANTS_FILE_PATTERN.test(file.path))
        .filter((file) => TOP_LEVEL_CONST_PATTERN.test(file.content))
        .map((file) => file.path),
    ).toEqual([]);
  });
});
