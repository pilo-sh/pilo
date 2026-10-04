import { describe, expect, it } from 'vitest';
import { ContactMessage } from './contact-message.js';
import { ContactTopic } from './contact-topic.js';
import { ContactMessageInvalidError } from './errors.js';

const now = new Date('2026-10-01T10:00:00Z');
const valid = {
  id: 'ctm_01',
  name: ' Ada Lovelace ',
  email: 'Ada@Example.com',
  topic: 'PRESS',
  message: ' Hello team ',
  now,
};

describe('ContactMessage.send', () => {
  it('normalizes the message', () => {
    expect(ContactMessage.send(valid).toState()).toEqual({
      id: 'ctm_01',
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      topic: 'PRESS',
      message: 'Hello team',
      createdAt: now,
    });
  });

  it('makes the name optional (blank means absent)', () => {
    expect(ContactMessage.send({ ...valid, name: '   ' }).toState().name).toBeNull();
    expect(ContactMessage.send({ ...valid, name: undefined }).toState().name).toBeNull();
  });

  it.each([
    ['long name', { name: 'x'.repeat(121) }],
    ['invalid email', { email: 'nope' }],
    ['blank message', { message: '' }],
    ['long message', { message: 'x'.repeat(5001) }],
  ])('rejects a %s', (_label, overrides) => {
    expect(() => ContactMessage.send({ ...valid, ...overrides })).toThrow(
      ContactMessageInvalidError,
    );
  });
});

describe('ContactTopic.define', () => {
  it('accepts upper snake case codes only', () => {
    expect(ContactTopic.define({ code: 'EARLY_ACCESS', now }).code).toBe('EARLY_ACCESS');
    expect(() => ContactTopic.define({ code: 'press', now })).toThrow(ContactMessageInvalidError);
  });
});
