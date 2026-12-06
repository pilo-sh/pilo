import { and, desc, eq, lt } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type {
  ContactMessageCriteria,
  ContactMessageRepository,
} from '../application/contact.types.js';
import type { ContactMessage } from '../domain/contact-message.js';
import type { ContactMessageState } from '../domain/contact.types.js';
import { contactMessages } from './contact.schema.js';

export class PostgresContactMessageRepository implements ContactMessageRepository {
  constructor(private readonly db: Database) {}

  async insert(message: ContactMessage): Promise<void> {
    await this.db.insert(contactMessages).values(message.toState());
  }

  list(criteria: ContactMessageCriteria): Promise<ContactMessageState[]> {
    return this.db
      .select()
      .from(contactMessages)
      .where(
        and(
          criteria.topic === undefined ? undefined : eq(contactMessages.topic, criteria.topic),
          criteria.before === undefined ? undefined : lt(contactMessages.id, criteria.before),
        ),
      )
      .orderBy(desc(contactMessages.id))
      .limit(criteria.limit);
  }
}
