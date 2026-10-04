import { describe, expect, it } from 'vitest';
import {
  ContactMessageInvalidError,
  ContactTopicAlreadyExistsError,
  ContactTopicNotFoundError,
} from '../domain/errors.js';
import { AddContactTopic } from './add-contact-topic.js';
import { ListContactTopics } from './list-contact-topics.js';
import { RemoveContactTopic } from './remove-contact-topic.js';
import { InMemoryContactSettings, InMemoryContactTopics } from './testing.js';
import { UpdateContactSettings } from './update-contact-settings.js';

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

describe('UpdateContactSettings', () => {
  it('normalizes and deduplicates recipients, and caps their number', async () => {
    const settings = new InMemoryContactSettings();
    const update = new UpdateContactSettings(settings, () => now);
    await update.execute({ notificationRecipients: ['Team@Example.com', 'team@example.com'] });
    expect(settings.state).toEqual({
      notificationRecipients: ['team@example.com'],
      updatedAt: now,
    });
    await expect(
      update.execute({
        notificationRecipients: Array.from({ length: 11 }, (_, index) => `t${index}@example.com`),
      }),
    ).rejects.toThrow(ContactMessageInvalidError);
  });
});
