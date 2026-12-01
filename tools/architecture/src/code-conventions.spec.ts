import { describe, expect, it } from 'vitest';
import {
  CONSTANTS_FILE_PATTERN,
  CONTROLLER_FILE_PATTERN,
  DECLARED_QUERY_PATTERN,
  SOURCE_ROOTS,
  TEST_FILE_PATTERN,
  TOP_LEVEL_CONST_PATTERN,
  TOP_LEVEL_TYPE_PATTERN,
  TYPES_FILE_PATTERN,
  VALIDATED_QUERY_PATTERN,
} from './architecture.constants.js';
import { sources } from './sources.js';

// Readability conventions (docs/DEVELOPMENT.md → Code conventions): types and constants live
// in dedicated files instead of being mixed with code. Tests may keep local fixtures.
const files = SOURCE_ROOTS.flatMap((root) => sources(root)).filter(
  (file) => file.path.includes('/src/') && !TEST_FILE_PATTERN.test(file.path),
);

// The schemas a controller names with a pattern, sorted.
const schemas = (content: string, pattern: RegExp) =>
  [...content.matchAll(pattern)].map((match) => match[1]).toSorted();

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

  // The OpenAPI contract (docs/API.md) lists what a route accepts: a query validated by a Zod
  // schema is declared from that same schema, once per route.
  it('declares every validated query in the OpenAPI from its schema', () => {
    expect(
      files
        .filter((file) => CONTROLLER_FILE_PATTERN.test(file.path))
        .filter(
          (file) =>
            schemas(file.content, VALIDATED_QUERY_PATTERN).join() !==
            schemas(file.content, DECLARED_QUERY_PATTERN).join(),
        )
        .map((file) => file.path),
    ).toEqual([]);
  });
});
