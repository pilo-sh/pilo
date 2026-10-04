import type { ContactTopic } from '../domain/contact-topic.js';
import type { ContactTopicRepository } from './contact.types.js';

export class ListContactTopics {
  constructor(private readonly topics: ContactTopicRepository) {}

  execute(): Promise<ContactTopic[]> {
    return this.topics.list();
  }
}
