import { ContactTopic } from '../domain/contact-topic.js';
import type { ContactTopicRepository } from './contact.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).
export class InMemoryContactTopics implements ContactTopicRepository {
  readonly rows = new Map<string, ReturnType<ContactTopic['toState']>>();

  constructor(codes: string[] = []) {
    for (const code of codes) {
      this.rows.set(code, { code, createdAt: new Date(0) });
    }
  }

  async exists(code: string) {
    return this.rows.has(code);
  }

  async list() {
    return [...this.rows.values()].map((row) => ContactTopic.restore(row));
  }

  async insert(topic: ContactTopic) {
    if (this.rows.has(topic.code)) {
      return false;
    }
    this.rows.set(topic.code, topic.toState());
    return true;
  }

  async delete(code: string) {
    return this.rows.delete(code);
  }
}
