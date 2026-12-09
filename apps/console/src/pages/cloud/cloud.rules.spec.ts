import { describe, expect, it } from 'vitest';
import { codeFrom, isSlug, slugFrom, verifyStateOf, waitOf } from './cloud.rules';

describe('the cloud pages’ rules', () => {
  it('suggests a slug the instance accepts from a name', () => {
    expect(slugFrom('Acme')).toBe('acme');
    expect(slugFrom('  Café de l’Été — 2026!  ')).toBe('cafe-de-l-ete-2026');
    expect(slugFrom('---')).toBe('');
    expect(slugFrom('')).toBe('');
    const long = slugFrom(`${'a'.repeat(62)} b c`);
    expect(long).toBe('a'.repeat(62));
    expect(isSlug(long)).toBe(true);
    for (const name of ['Acme', 'Mon App n°2', 'x', '東京 Tokyo']) {
      expect(isSlug(slugFrom(name)), name).toBe(true);
    }
  });

  it('accepts a slug as the instance does', () => {
    for (const slug of ['a', 'acme', 'my-app-2', '0', 'a'.repeat(63)]) {
      expect(isSlug(slug), slug).toBe(true);
    }
    for (const slug of ['', '-acme', 'acme-', 'Acme', 'my app', 'my_app', 'a'.repeat(64), 'é']) {
      expect(isSlug(slug), slug).toBe(false);
    }
  });

  it('keeps the six digits of a code', () => {
    expect(codeFrom('123 456')).toBe('123456');
    expect(codeFrom('12a3')).toBe('123');
    expect(codeFrom('1234567')).toBe('123456');
  });

  it('words a wait in seconds under a minute, in minutes above', () => {
    expect(waitOf(59)).toEqual({ unit: 'seconds', count: 59 });
    expect(waitOf(60)).toEqual({ unit: 'minutes', count: 1 });
    expect(waitOf(61)).toEqual({ unit: 'minutes', count: 2 });
  });

  it('reads a sign-up from a history entry, and nothing else', () => {
    expect(verifyStateOf({ email: 'ada@example.test', retryAfter: 30 })).toEqual({
      email: 'ada@example.test',
      retryAfter: 30,
    });
    expect(verifyStateOf({ email: 'ada@example.test' })).toEqual({
      email: 'ada@example.test',
      retryAfter: 0,
    });
    for (const state of [null, undefined, 'text', {}, { email: '' }, { email: 1 }]) {
      expect(verifyStateOf(state)).toBeUndefined();
    }
  });
});
