import { ContactTopic } from '../domain/contact-topic.js';
import { ContactTopicAlreadyExistsError } from '../domain/errors.js';
import type { Clock, ContactTopicRepository } from './contact.types.js';

export class AddContactTopic {
  constructor(
    private readonly topics: ContactTopicRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { code: string }): Promise<ContactTopic> {
    const topic = ContactTopic.define({ code: input.code, now: this.clock() });
    if (!(await this.topics.insert(topic))) {
      throw new ContactTopicAlreadyExistsError(topic.code);
    }
    return topic;
  }
}
