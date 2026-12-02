import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { ProductTranslationRepository } from '../application/catalog.types.js';
import type { ProductTranslation } from '../domain/product-translation.js';
import { toTranslation } from './catalog.mapping.js';
import { catalogProductTranslations } from './catalog.schema.js';

export class PostgresProductTranslationRepository implements ProductTranslationRepository {
  constructor(private readonly db: Database) {}

  async listForRevisions(revisionIds: string[]): Promise<ProductTranslation[]> {
    if (revisionIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select()
      .from(catalogProductTranslations)
      .where(inArray(catalogProductTranslations.revisionId, revisionIds))
      .orderBy(asc(catalogProductTranslations.locale));
    return rows.map(toTranslation);
  }

  async put(translation: ProductTranslation): Promise<void> {
    const { revisionId, locale, ...content } = translation.toState();
    await this.db
      .insert(catalogProductTranslations)
      .values({ revisionId, locale, ...content })
      .onConflictDoUpdate({
        target: [catalogProductTranslations.revisionId, catalogProductTranslations.locale],
        set: content,
      });
  }

  async delete(revisionId: string, locale: string): Promise<boolean> {
    const deleted = await this.db
      .delete(catalogProductTranslations)
      .where(
        and(
          eq(catalogProductTranslations.revisionId, revisionId),
          eq(catalogProductTranslations.locale, locale),
        ),
      )
      .returning({ locale: catalogProductTranslations.locale });
    return deleted.length > 0;
  }
}
