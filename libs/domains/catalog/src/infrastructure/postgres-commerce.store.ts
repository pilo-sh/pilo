import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  withTenantContext,
} from '@pilo-platform/database';
import { generateId } from '@pilo-platform/ids';
import type { CommerceStore, OrganizationCommerce } from '../application/catalog.types.js';
import { ALLOCATION_ID_PREFIX } from '../domain/catalog.constants.js';
import { toAllocation, toPurchase, toSubscription, toSubscriptionRow } from './catalog.mapping.js';
import { catalogAllocations, purchases, subscriptions } from './catalog.schema.js';
import { PostgresCatalogSettingsRepository } from './postgres-catalog-settings.repository.js';
import { PostgresMarketRepository } from './postgres-market.repository.js';
import { PostgresOfferGroupRepository } from './postgres-offer-group.repository.js';
import { PostgresOfferRevisionRepository } from './postgres-offer-revision.repository.js';
import { PostgresOfferRepository } from './postgres-offer.repository.js';
import { PostgresPriceRepository } from './postgres-price.repository.js';

export class PostgresCommerceStore implements CommerceStore {
  constructor(private readonly db: Database) {}

  // Organization context, and a transaction-scoped advisory lock on the organization.
  forOrganization<T>(
    organizationId: string,
    work: (commerce: OrganizationCommerce) => Promise<T>,
  ): Promise<T> {
    return withTenantContext(this.db, { organizationId }, async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`catalog:${organizationId}`}, 0))`,
      );
      return work(this.commerce(tx, organizationId));
    });
  }

  async organizationOfSubscription(subscriptionId: string): Promise<string | null> {
    const [row] = await withTenantContext(this.db, { crossTenant: true }, (tx) =>
      tx
        .select({ organizationId: subscriptions.organizationId })
        .from(subscriptions)
        .where(eq(subscriptions.id, subscriptionId)),
    );
    return row?.organizationId ?? null;
  }

  async organizationOfPurchase(purchaseId: string): Promise<string | null> {
    const [row] = await withTenantContext(this.db, { crossTenant: true }, (tx) =>
      tx
        .select({ organizationId: purchases.organizationId })
        .from(purchases)
        .where(eq(purchases.id, purchaseId)),
    );
    return row?.organizationId ?? null;
  }

  async organizationsWithRevisions(revisionIds: string[]): Promise<string[]> {
    if (revisionIds.length === 0) {
      return [];
    }
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const rows = await tx
        .selectDistinct({ organizationId: subscriptions.organizationId })
        .from(subscriptions)
        .where(inArray(subscriptions.revisionId, revisionIds));
      const purchaseRows = await tx
        .selectDistinct({ organizationId: purchases.organizationId })
        .from(purchases)
        .where(inArray(purchases.revisionId, revisionIds));
      return [...new Set([...rows, ...purchaseRows].map((row) => row.organizationId))];
    });
  }

  private commerce(tx: DatabaseTransaction, organizationId: string): OrganizationCommerce {
    return {
      lookups: {
        offers: new PostgresOfferRepository(tx),
        revisions: new PostgresOfferRevisionRepository(tx),
        prices: new PostgresPriceRepository(tx),
        groups: new PostgresOfferGroupRepository(tx),
        markets: new PostgresMarketRepository(tx),
        settings: new PostgresCatalogSettingsRepository(tx),
      },
      subscriptions: async () => {
        const rows = await tx
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.organizationId, organizationId))
          .orderBy(asc(subscriptions.createdAt), asc(subscriptions.id));
        return rows.map(toSubscription);
      },
      purchases: async () => {
        const rows = await tx
          .select()
          .from(purchases)
          .where(eq(purchases.organizationId, organizationId))
          .orderBy(asc(purchases.createdAt), asc(purchases.id));
        return rows.map(toPurchase);
      },
      allocations: async (owner) => {
        const filter = owner.subscriptionId
          ? eq(catalogAllocations.subscriptionId, owner.subscriptionId)
          : eq(catalogAllocations.purchaseId, owner.purchaseId ?? '');
        const rows = await tx
          .select()
          .from(catalogAllocations)
          .where(and(eq(catalogAllocations.organizationId, organizationId), filter));
        return rows.map(toAllocation);
      },
      allAllocations: async () => {
        const rows = await tx
          .select()
          .from(catalogAllocations)
          .where(eq(catalogAllocations.organizationId, organizationId))
          .orderBy(asc(catalogAllocations.periodStart), asc(catalogAllocations.createdAt));
        return rows.map(toAllocation);
      },
      insertSubscription: async (subscription) => {
        await tx.insert(subscriptions).values(toSubscriptionRow(subscription));
      },
      saveSubscription: async (subscription) => {
        const { id, ...row } = toSubscriptionRow(subscription);
        await tx.update(subscriptions).set(row).where(eq(subscriptions.id, id));
      },
      insertPurchase: async (purchase) => {
        await tx.insert(purchases).values(purchase.toState());
      },
      savePurchase: async (purchase) => {
        const { id, ...state } = purchase.toState();
        await tx.update(purchases).set(state).where(eq(purchases.id, id));
      },
      grant: async (owner, allocations, now) => {
        if (allocations.length === 0) {
          return;
        }
        await tx
          .insert(catalogAllocations)
          .values(
            allocations.map((allocation) => ({
              id: generateId(ALLOCATION_ID_PREFIX),
              organizationId: owner.organizationId,
              subscriptionId: owner.subscriptionId ?? null,
              purchaseId: owner.purchaseId ?? null,
              ...allocation,
              createdAt: now,
            })),
          )
          .onConflictDoNothing({ target: catalogAllocations.idempotencyKey });
      },
    };
  }
}
