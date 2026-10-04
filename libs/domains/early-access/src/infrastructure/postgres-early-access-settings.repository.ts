import { eq } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { EarlyAccessSettingsRepository } from '../application/early-access.types.js';
import { EarlyAccessSettings } from '../domain/early-access-settings.js';
import { EARLY_ACCESS_SETTINGS_ROW_ID } from './early-access.constants.js';
import { earlyAccessSettings } from './early-access.schema.js';

export class PostgresEarlyAccessSettingsRepository implements EarlyAccessSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(): Promise<EarlyAccessSettings> {
    const [row] = await this.db
      .select()
      .from(earlyAccessSettings)
      .where(eq(earlyAccessSettings.id, EARLY_ACCESS_SETTINGS_ROW_ID));
    return row
      ? EarlyAccessSettings.restore({
          referralUrlTemplate: row.referralUrlTemplate,
          updatedAt: row.updatedAt,
        })
      : EarlyAccessSettings.initial();
  }

  async save(settings: EarlyAccessSettings): Promise<void> {
    const { referralUrlTemplate, updatedAt } = settings.toState();
    const values = { referralUrlTemplate, updatedAt: updatedAt ?? new Date() };
    await this.db
      .insert(earlyAccessSettings)
      .values({ id: EARLY_ACCESS_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({ target: earlyAccessSettings.id, set: values });
  }
}
