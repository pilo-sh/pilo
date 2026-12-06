import { describe, expect, it } from 'vitest';
import { ContactMessage } from '../domain/contact-message.js';
import { ListContactMessages } from './list-contact-messages.js';
import { InMemoryContactMessages } from './testing.js';

const sent = (id: string, topic: string) =>
  ContactMessage.send({
    id,
    name: null,
    email: 'ada@example.com',
    topic,
    message: `Message ${id}`,
    now: new Date('2026-10-01T10:00:00Z'),
  });

describe('ListContactMessages', () => {
  it('pages the messages newest first, by topic when asked', async () => {
    const messages = new InMemoryContactMessages();
    for (const message of [
      sent('ctm_1', 'PROJECT'),
      sent('ctm_2', 'JOBS'),
      sent('ctm_3', 'PROJECT'),
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      await messages.insert(message);
    }
    const list = new ListContactMessages(messages);

    const first = await list.execute({ limit: 2 });
    expect(first.items.map((item) => item.id)).toEqual(['ctm_3', 'ctm_2']);
    expect(first.nextCursor).toBe('ctm_2');
    const second = await list.execute({ limit: 2, before: 'ctm_2' });
    expect(second.items.map((item) => item.id)).toEqual(['ctm_1']);
    expect(second.nextCursor).toBeNull();

    const projects = await list.execute({ limit: 5, topic: 'PROJECT' });
    expect(projects.items.map((item) => item.id)).toEqual(['ctm_3', 'ctm_1']);
  });
});
