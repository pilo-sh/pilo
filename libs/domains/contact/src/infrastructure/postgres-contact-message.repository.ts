import type { Database } from '@pilo-platform/database';
import type { ContactMessageRepository } from '../application/contact.types.js';
import type { ContactMessage } from '../domain/contact-message.js';
import { contactMessages } from './contact.schema.js';

export class PostgresContactMessageRepository implements ContactMessageRepository {
  constructor(private readonly db: Database) {}

  async insert(message: ContactMessage): Promise<void> {
    await this.db.insert(contactMessages).values(message.toState());
  }
}
