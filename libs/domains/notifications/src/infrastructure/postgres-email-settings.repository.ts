import { withoutApplication } from '@pilo/database';
import { eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { EmailSettingsRepository } from '../application/notifications.types.js';
import { EmailSettings } from '../domain/email-settings.js';
import { EMAIL_SETTINGS_ROW_ID } from './notifications.constants.js';
import { emailSettings } from './notifications.schema.js';

export class PostgresEmailSettingsRepository implements EmailSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(): Promise<EmailSettings | null> {
    const [row] = await this.db
      .select()
      .from(emailSettings)
      .where(eq(emailSettings.id, EMAIL_SETTINGS_ROW_ID));
    if (!row) {
      return null;
    }
    const { id: _id, ...state } = withoutApplication(row);
    return EmailSettings.restore(state);
  }

  async save(settings: EmailSettings): Promise<void> {
    const values = settings.toState();
    await this.db
      .insert(emailSettings)
      .values({ id: EMAIL_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({ target: [emailSettings.applicationId, emailSettings.id], set: values });
  }
}
