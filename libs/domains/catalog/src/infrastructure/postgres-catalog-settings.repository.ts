import { eq } from 'drizzle-orm';
import type { DatabaseExecutor } from '@pilo/database';
import type { CatalogSettingsRepository } from '../application/catalog.types.js';
import { CatalogSettings } from '../domain/catalog-settings.js';
import { CATALOG_SETTINGS_ROW_ID } from './catalog.constants.js';
import { toSettings } from './catalog.mapping.js';
import { catalogSettings } from './catalog.schema.js';

export class PostgresCatalogSettingsRepository implements CatalogSettingsRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async get(): Promise<CatalogSettings> {
    const [row] = await this.db
      .select()
      .from(catalogSettings)
      .where(eq(catalogSettings.id, CATALOG_SETTINGS_ROW_ID));
    return row ? toSettings(row) : CatalogSettings.initial();
  }

  async save(settings: CatalogSettings): Promise<void> {
    const { updatedAt, ...state } = settings.toState();
    const values = { ...state, updatedAt: updatedAt ?? new Date() };
    await this.db
      .insert(catalogSettings)
      .values({ id: CATALOG_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({
        target: [catalogSettings.applicationId, catalogSettings.id],
        set: values,
      });
  }
}
