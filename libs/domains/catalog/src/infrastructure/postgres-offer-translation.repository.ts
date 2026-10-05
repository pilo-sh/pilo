import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { OfferTranslationRepository } from '../application/catalog.types.js';
import type { OfferTranslation } from '../domain/offer-translation.js';
import { toTranslation } from './catalog.mapping.js';
import { catalogOfferTranslations } from './catalog.schema.js';

export class PostgresOfferTranslationRepository implements OfferTranslationRepository {
  constructor(private readonly db: Database) {}

  async listForRevisions(revisionIds: string[]): Promise<OfferTranslation[]> {
    if (revisionIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select()
      .from(catalogOfferTranslations)
      .where(inArray(catalogOfferTranslations.revisionId, revisionIds))
      .orderBy(asc(catalogOfferTranslations.locale));
    return rows.map(toTranslation);
  }

  async put(translation: OfferTranslation): Promise<void> {
    const { revisionId, locale, ...content } = translation.toState();
    await this.db
      .insert(catalogOfferTranslations)
      .values({ revisionId, locale, ...content })
      .onConflictDoUpdate({
        target: [catalogOfferTranslations.revisionId, catalogOfferTranslations.locale],
        set: content,
      });
  }

  async delete(revisionId: string, locale: string): Promise<boolean> {
    const deleted = await this.db
      .delete(catalogOfferTranslations)
      .where(
        and(
          eq(catalogOfferTranslations.revisionId, revisionId),
          eq(catalogOfferTranslations.locale, locale),
        ),
      )
      .returning({ locale: catalogOfferTranslations.locale });
    return deleted.length > 0;
  }
}
