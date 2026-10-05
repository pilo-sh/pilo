import { and, asc, eq } from 'drizzle-orm';
import type { DatabaseExecutor } from '@pilo-platform/database';
import type { OfferRevisionRepository } from '../application/catalog.types.js';
import type { EntitlementType } from '../domain/catalog.types.js';
import type { OfferRevision } from '../domain/offer-revision.js';
import type { Offer } from '../domain/offer.js';
import { toRevision } from './catalog.mapping.js';
import { catalogOfferRevisions, catalogOffers } from './catalog.schema.js';

export class PostgresOfferRevisionRepository implements OfferRevisionRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async findById(id: string): Promise<OfferRevision | null> {
    const [row] = await this.db
      .select()
      .from(catalogOfferRevisions)
      .where(eq(catalogOfferRevisions.id, id));
    return row ? toRevision(row) : null;
  }

  async findByNumber(offerId: string, number: number): Promise<OfferRevision | null> {
    const [row] = await this.db
      .select()
      .from(catalogOfferRevisions)
      .where(
        and(eq(catalogOfferRevisions.offerId, offerId), eq(catalogOfferRevisions.number, number)),
      );
    return row ? toRevision(row) : null;
  }

  async listForOffer(offerId: string): Promise<OfferRevision[]> {
    const rows = await this.db
      .select()
      .from(catalogOfferRevisions)
      .where(eq(catalogOfferRevisions.offerId, offerId))
      .orderBy(asc(catalogOfferRevisions.number));
    return rows.map(toRevision);
  }

  async publish(offer: Offer, revision: OfferRevision): Promise<void> {
    const { id, ...state } = offer.toState();
    await this.db.transaction(async (tx) => {
      await tx.insert(catalogOfferRevisions).values(revision.toState());
      await tx.update(catalogOffers).set(state).where(eq(catalogOffers.id, id));
    });
  }

  async entitlementTypes(): Promise<Map<string, EntitlementType>> {
    const rows = await this.db
      .select({ entitlements: catalogOfferRevisions.entitlements })
      .from(catalogOfferRevisions);
    return new Map(
      rows.flatMap((row) => row.entitlements.map((grant) => [grant.key, grant.type] as const)),
    );
  }
}
