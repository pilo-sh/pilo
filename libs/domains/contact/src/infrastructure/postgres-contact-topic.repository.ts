import { withoutApplication } from '@pilo/database';
import { asc, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { ContactTopicRepository } from '../application/contact.types.js';
import { ContactTopic } from '../domain/contact-topic.js';
import { contactTopics } from './contact.schema.js';

export class PostgresContactTopicRepository implements ContactTopicRepository {
  constructor(private readonly db: Database) {}

  async exists(code: string): Promise<boolean> {
    const rows = await this.db
      .select({ code: contactTopics.code })
      .from(contactTopics)
      .where(eq(contactTopics.code, code));
    return rows.length > 0;
  }

  async list(): Promise<ContactTopic[]> {
    const rows = await this.db.select().from(contactTopics).orderBy(asc(contactTopics.code));
    return rows.map((row) => ContactTopic.restore(withoutApplication(row)));
  }

  async insert(topic: ContactTopic): Promise<boolean> {
    const inserted = await this.db
      .insert(contactTopics)
      .values(topic.toState())
      .onConflictDoNothing()
      .returning({ code: contactTopics.code });
    return inserted.length > 0;
  }

  async delete(code: string): Promise<boolean> {
    const deleted = await this.db
      .delete(contactTopics)
      .where(eq(contactTopics.code, code))
      .returning({ code: contactTopics.code });
    return deleted.length > 0;
  }
}
