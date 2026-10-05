import { eq } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { CatalogSettingsRepository } from '../application/catalog.types.js';
import { CatalogSettings } from '../domain/catalog-settings.js';
import { CATALOG_SETTINGS_ROW_ID } from './catalog.constants.js';
import { toSettings } from './catalog.mapping.js';
import { catalogSettings } from './catalog.schema.js';

export class PostgresCatalogSettingsRepository implements CatalogSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(): Promise<CatalogSettings> {
    const [row] = await this.db
      .select()
      .from(catalogSettings)
      .where(eq(catalogSettings.id, CATALOG_SETTINGS_ROW_ID));
    return row ? toSettings(row) : CatalogSettings.initial();
  }

  async save(settings: CatalogSettings): Promise<void> {
    const { defaultPlan, upgradeTiming, downgradeTiming, updatedAt } = settings.toState();
    const values = {
      defaultOfferId: defaultPlan?.offerId ?? null,
      defaultPriceId: defaultPlan?.priceId ?? null,
      upgradeTiming,
      downgradeTiming,
      updatedAt: updatedAt ?? new Date(),
    };
    await this.db
      .insert(catalogSettings)
      .values({ id: CATALOG_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({ target: catalogSettings.id, set: values });
  }
}
