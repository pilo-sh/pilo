import type {
  ContactMessageCriteria,
  ContactMessagePage,
  ContactMessageRepository,
} from './contact.types.js';

// Admin: the messages sent through the contact form, newest first, paged (#221).
export class ListContactMessages {
  constructor(private readonly messages: ContactMessageRepository) {}

  async execute(criteria: ContactMessageCriteria): Promise<ContactMessagePage> {
    // One more than asked tells whether a next page exists.
    const rows = await this.messages.list({ ...criteria, limit: criteria.limit + 1 });
    const items = rows.slice(0, criteria.limit);
    return {
      items,
      nextCursor: rows.length > criteria.limit ? (items.at(-1)?.id ?? null) : null,
    };
  }
}
