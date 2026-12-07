import { eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { WebhookSettingsRepository } from '../application/webhooks.types.js';
import type { WebhookSettingsState } from '../domain/webhooks.types.js';
import { WEBHOOK_SETTINGS_ROW_ID } from './webhooks.constants.js';
import { webhookSettings } from './webhooks.schema.js';

export class PostgresWebhookSettingsRepository implements WebhookSettingsRepository {
  constructor(private readonly db: Database) {}

  // Never configured: private addresses are refused (ADR-018 § 4).
  async get(): Promise<WebhookSettingsState> {
    const [row] = await this.db
      .select()
      .from(webhookSettings)
      .where(eq(webhookSettings.id, WEBHOOK_SETTINGS_ROW_ID));
    return row
      ? { allowPrivateAddresses: row.allowPrivateAddresses, updatedAt: row.updatedAt }
      : { allowPrivateAddresses: false, updatedAt: null };
  }

  async save(settings: WebhookSettingsState): Promise<void> {
    const values = {
      allowPrivateAddresses: settings.allowPrivateAddresses,
      updatedAt: settings.updatedAt ?? new Date(),
    };
    await this.db
      .insert(webhookSettings)
      .values({ id: WEBHOOK_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({
        target: [webhookSettings.applicationId, webhookSettings.id],
        set: values,
      });
  }
}
