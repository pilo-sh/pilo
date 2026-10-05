import { asc, eq, or, sql } from 'drizzle-orm';
import {
  type DatabaseExecutor,
  uniqueViolationConstraint,
  setTenantContext,
} from '@pilo-platform/database';
import type { OfferRepository } from '../application/catalog.types.js';
import type { OfferRevision } from '../domain/offer-revision.js';
import type { Offer } from '../domain/offer.js';
import { CATALOG_CONSTRAINTS } from './catalog.constants.js';
import { toOffer } from './catalog.mapping.js';
import {
  catalogOfferRevisions,
  catalogOffers,
  purchases,
  subscriptions,
} from './catalog.schema.js';

export class PostgresOfferRepository implements OfferRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async list(): Promise<Offer[]> {
    const rows = await this.db.select().from(catalogOffers).orderBy(asc(catalogOffers.createdAt));
    return rows.map(toOffer);
  }

  async findByKey(key: string): Promise<Offer | null> {
    const [row] = await this.db.select().from(catalogOffers).where(eq(catalogOffers.key, key));
    return row ? toOffer(row) : null;
  }

  async findById(id: string): Promise<Offer | null> {
    const [row] = await this.db.select().from(catalogOffers).where(eq(catalogOffers.id, id));
    return row ? toOffer(row) : null;
  }

  async insert(offer: Offer, firstRevision: OfferRevision): Promise<'saved' | 'key_taken'> {
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(catalogOffers).values(offer.toState());
        await tx.insert(catalogOfferRevisions).values(firstRevision.toState());
      });
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === CATALOG_CONSTRAINTS.uniqueOfferKey) {
        return 'key_taken';
      }
      throw error;
    }
  }

  async save(offer: Offer): Promise<void> {
    const { id, ...state } = offer.toState();
    await this.db.update(catalogOffers).set(state).where(eq(catalogOffers.id, id));
  }

  // Reads subscriptions and purchases of every organization: an explicit admin operation, on
  // the pool (never inside an organization's transaction, whose context it would replace).
  isSold(offerId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await setTenantContext(tx, { crossTenant: true });
      // Scheduled changes count too: they will reference the offer at the end of a period.
      const [subscription] = await tx
        .select({ id: subscriptions.id })
        .from(subscriptions)
        .where(
          or(
            eq(subscriptions.offerId, offerId),
            sql`${subscriptions.pendingChange}->>'offerId' = ${offerId}`,
          ),
        )
        .limit(1);
      const [purchase] = await tx
        .select({ id: purchases.id })
        .from(purchases)
        .where(eq(purchases.offerId, offerId))
        .limit(1);
      return Boolean(subscription ?? purchase);
    });
  }

  async delete(offerId: string): Promise<void> {
    await this.db.delete(catalogOffers).where(eq(catalogOffers.id, offerId));
  }
}
