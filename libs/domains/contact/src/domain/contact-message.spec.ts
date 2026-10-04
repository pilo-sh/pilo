import { describe, expect, it } from 'vitest';
import { ContactMessage } from './contact-message.js';
import { ContactMessageInvalidError } from './errors.js';

const now = new Date('2026-10-01T10:00:00Z');
const valid = {
  id: 'ctm_01',
  name: ' Ada Lovelace ',
  email: 'Ada@Example.com',
  topic: 'PRESS' as const,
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

  it.each([
    ['blank name', { name: '  ' }],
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
