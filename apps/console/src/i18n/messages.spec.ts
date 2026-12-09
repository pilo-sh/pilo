import { describe, expect, it } from 'vitest';
import { CONSOLE_LOCALES } from './i18n.constants';
import { messagesOf } from './messages';
import { CLOUD_MESSAGES } from './messages.constants';

// The messages of the pages cloud mode does not have: the health line, the admins' own sign-in,
// the first run, and managing admins. Nobody reads them there.
const SELF_HOSTED_ONLY = [
  'status.',
  'signIn.lead',
  'setup.',
  'errors.setupClosed',
  'errors.lastOwner',
];

function flatten(node: unknown, prefix = '', out: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out[path] = value;
    else flatten(value, path, out);
  }
  return out;
}

const placeholders = (message: string) =>
  [...message.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).toSorted();

describe("the console's words by mode (ADR-022 § 8)", () => {
  it('never name the instance to a developer, in any language', () => {
    for (const locale of CONSOLE_LOCALES) {
      const named = Object.entries(flatten(messagesOf('cloud', locale)))
        .filter(([key]) => !SELF_HOSTED_ONLY.some((prefix) => key.startsWith(prefix)))
        .filter(([, message]) => /instance/i.test(message))
        .map(([key]) => key);
      expect(named, locale).toEqual([]);
    }
  });

  it('word again messages that exist, with the same values', () => {
    for (const locale of CONSOLE_LOCALES) {
      const selfHosted = flatten(messagesOf('self-hosted', locale));
      const cloud = flatten(messagesOf('cloud', locale));
      for (const [key, message] of Object.entries(flatten(CLOUD_MESSAGES[locale]))) {
        expect(selfHosted[key], `${locale} ${key}`).toBeTypeOf('string');
        expect(cloud[key], `${locale} ${key}`).toBe(message);
        expect(placeholders(message), `${locale} ${key}`).toEqual(placeholders(selfHosted[key]!));
      }
      // Nothing else differs between the two modes.
      expect(Object.keys(cloud).toSorted()).toEqual(Object.keys(selfHosted).toSorted());
    }
  });

  it('word the same messages in every language', () => {
    expect(Object.keys(flatten(CLOUD_MESSAGES.fr)).toSorted()).toEqual(
      Object.keys(flatten(CLOUD_MESSAGES.en)).toSorted(),
    );
  });

  it('leave a self-hosted console its words', () => {
    const selfHosted = flatten(messagesOf('self-hosted', 'en'));
    expect(selfHosted['ready.title']).toBe('Get your instance ready');
    expect(flatten(messagesOf('cloud', 'en'))['ready.title']).toBe('Get your application ready');
  });
});
