import { ContactTopicNotFoundError } from '../domain/errors.js';
import type { ContactTopicRepository } from './contact.types.js';

// Existing messages keep the removed topic: only future messages are affected.
export class RemoveContactTopic {
  constructor(private readonly topics: ContactTopicRepository) {}

  async execute(input: { code: string }): Promise<void> {
    if (!(await this.topics.delete(input.code))) {
      throw new ContactTopicNotFoundError(input.code);
    }
  }
}
