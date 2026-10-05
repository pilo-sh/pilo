import { eq } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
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
    return row
      ? UsageSettings.restore({ unitName: row.unitName, updatedAt: row.updatedAt })
      : UsageSettings.initial();
  }

  async save(settings: UsageSettings): Promise<void> {
    const { unitName, updatedAt } = settings.toState();
    const values = { unitName, updatedAt: updatedAt ?? new Date() };
    await this.db
      .insert(usageSettings)
      .values({ id: USAGE_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({ target: usageSettings.id, set: values });
  }
}
