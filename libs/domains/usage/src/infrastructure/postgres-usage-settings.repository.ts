import { withoutApplication } from '@pilo/database';
import { eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { UsageSettingsRepository } from '../application/usage.types.js';
import { UsageSettings } from '../domain/usage-settings.js';
import { USAGE_SETTINGS_ROW_ID } from './usage.constants.js';
import { usageSettings } from './usage.schema.js';

export class PostgresUsageSettingsRepository implements UsageSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(): Promise<UsageSettings> {
    const [row] = await this.db
      .select()
      .from(usageSettings)
      .where(eq(usageSettings.id, USAGE_SETTINGS_ROW_ID));
    if (!row) {
      return UsageSettings.initial();
    }
    const { id: _id, ...state } = withoutApplication(row);
    return UsageSettings.restore(state);
  }

  async save(settings: UsageSettings): Promise<void> {
    const { updatedAt, ...state } = settings.toState();
    const values = { ...state, updatedAt: updatedAt ?? new Date() };
    await this.db
      .insert(usageSettings)
      .values({ id: USAGE_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({ target: [usageSettings.applicationId, usageSettings.id], set: values });
  }
}
