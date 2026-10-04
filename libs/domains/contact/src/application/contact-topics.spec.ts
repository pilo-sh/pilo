import { describe, expect, it } from 'vitest';
import { ContactTopicAlreadyExistsError, ContactTopicNotFoundError } from '../domain/errors.js';
import { AddContactTopic } from './add-contact-topic.js';
import { ListContactTopics } from './list-contact-topics.js';
import { RemoveContactTopic } from './remove-contact-topic.js';
import { InMemoryContactTopics } from './testing.js';

const now = new Date('2026-10-01T10:00:00Z');

describe('contact topic whitelist', () => {
  it('adds, lists and removes topics', async () => {
    const topics = new InMemoryContactTopics();
    await new AddContactTopic(topics, () => now).execute({ code: 'PRESS' });
    const listed = await new ListContactTopics(topics).execute();
    expect(listed.map((topic) => topic.toState())).toEqual([{ code: 'PRESS', createdAt: now }]);
    await new RemoveContactTopic(topics).execute({ code: 'PRESS' });
    expect(topics.rows.size).toBe(0);
  });

  it('rejects duplicates and unknown codes', async () => {
    const topics = new InMemoryContactTopics(['PRESS']);
    await expect(new AddContactTopic(topics).execute({ code: 'PRESS' })).rejects.toThrow(
      ContactTopicAlreadyExistsError,
    );
    await expect(new RemoveContactTopic(topics).execute({ code: 'OTHER' })).rejects.toThrow(
      ContactTopicNotFoundError,
    );
  });
});
