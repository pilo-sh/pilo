import { eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { ContactSettingsRepository } from '../application/contact.types.js';
import { ContactSettings } from '../domain/contact-settings.js';
import { CONTACT_SETTINGS_ROW_ID } from './contact.constants.js';
import { contactSettings } from './contact.schema.js';

export class PostgresContactSettingsRepository implements ContactSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(): Promise<ContactSettings> {
    const [row] = await this.db
      .select()
      .from(contactSettings)
      .where(eq(contactSettings.id, CONTACT_SETTINGS_ROW_ID));
    return row
      ? ContactSettings.restore({
          notificationRecipients: row.notificationRecipients,
          updatedAt: row.updatedAt,
        })
      : ContactSettings.initial();
  }

  async save(settings: ContactSettings): Promise<void> {
    const { notificationRecipients, updatedAt } = settings.toState();
    const values = { notificationRecipients, updatedAt: updatedAt ?? new Date() };
    await this.db
      .insert(contactSettings)
      .values({ id: CONTACT_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({
        target: [contactSettings.applicationId, contactSettings.id],
        set: values,
      });
  }
}
