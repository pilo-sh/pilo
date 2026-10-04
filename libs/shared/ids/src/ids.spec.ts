import { describe, expect, it } from 'vitest';
import { ID_PATTERN } from './ids.constants.js';
import { encodeRandom, generateId } from './ids.js';

describe('generateId', () => {
  it('produces prefixed IDs matching the shared pattern', () => {
    const id = generateId('ear');
    expect(id).toMatch(ID_PATTERN);
    expect(id.startsWith('ear_')).toBe(true);
  });

  it('sorts by creation time', () => {
    const earlier = generateId('ctm', 1_700_000_000_000);
    const later = generateId('ctm', 1_700_000_000_001);
    expect(earlier < later).toBe(true);
  });

  it('does not repeat', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => generateId('ear')));
    expect(ids.size).toBe(1000);
  });

  it('rejects invalid prefixes', () => {
    expect(() => generateId('EAR')).toThrow();
    expect(() => generateId('toolong')).toThrow();
  });
});

describe('encodeRandom', () => {
  it('uses the URL-safe alphabet', () => {
    expect(encodeRandom(64)).toMatch(/^[0-9a-hjkmnp-tv-z]{64}$/);
  });
});
