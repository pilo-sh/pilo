import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  not,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { type Database, type DatabaseTransaction, Keyset, withTenantContext } from '@pilo/database';
import { generateId } from '@pilo/ids';
import type {
  CommerceStore,
  OrganizationCommerce,
  ProductCustomerCounts,
  ProductHoldingCount,
  PurchaseSalesCounts,
  PurchaseSalesCriteria,
  SalesScope,
  SubscriptionSalesCounts,
  SubscriptionSalesCriteria,
  SubscriptionSalesFilter,
} from '../application/catalog.types.js';
import type { SalesSubscriptionStatus } from '../domain/catalog.types.js';
import type { Purchase } from '../domain/purchase.js';
import type { Subscription } from '../domain/subscription.js';
import { ALLOCATION_ID_PREFIX } from '../domain/catalog.constants.js';
import { purchaseEvents, subscriptionEvents } from '../domain/catalog-events.js';
import type { CatalogEventWriter } from './catalog.types.js';
import { toAllocation, toPurchase, toSubscription, toSubscriptionRow } from './catalog.mapping.js';
import { catalogAllocations, purchases, subscriptions } from './catalog.schema.js';
import { PostgresCatalogSettingsRepository } from './postgres-catalog-settings.repository.js';
import { PostgresMarketRepository } from './postgres-market.repository.js';
import { PostgresProductGroupRepository } from './postgres-product-group.repository.js';
import { PostgresProductRevisionRepository } from './postgres-product-revision.repository.js';
import { PostgresProductRepository } from './postgres-product.repository.js';
import { PostgresPriceRepository } from './postgres-price.repository.js';

// Saving a subscription or a purchase also writes the events its transition reports, in the
// same transaction (ADR-018 § 3).
export class PostgresCommerceStore implements CommerceStore {
  // Oldest first, as `subscriptions()` and `purchases()`.
  private readonly subscriptionsByAge = new Keyset([
    { column: subscriptions.createdAt, kind: 'instant' },
    { column: subscriptions.id, kind: 'text' },
  ]);
  private readonly purchasesByAge = new Keyset([
    { column: purchases.createdAt, kind: 'instant' },
    { column: purchases.id, kind: 'text' },
  ]);
  // By period then by age, as `allAllocations()`; the id settles what that order left open.
  private readonly allocationsByPeriod = new Keyset([
    { column: catalogAllocations.periodStart, kind: 'instant' },
    { column: catalogAllocations.createdAt, kind: 'instant' },
    { column: catalogAllocations.id, kind: 'text' },
  ]);

  constructor(
    private readonly db: Database,
    private readonly events: CatalogEventWriter,
    private readonly clock: () => Date = () => new Date(),
  ) {}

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

  salesSubscriptions(criteria: SubscriptionSalesCriteria): Promise<Subscription[]> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const rows = await tx
        .select()
        .from(subscriptions)
        .where(
          and(
            salesScope(subscriptions, criteria),
            criteria.status === undefined ? undefined : salesStatus(criteria)[criteria.status],
            criteria.before === undefined ? undefined : lt(subscriptions.id, criteria.before),
          ),
        )
        .orderBy(desc(subscriptions.id))
        .limit(criteria.limit);
      return rows.map(toSubscription);
    });
  }

  salesSubscriptionCounts(
    filter: SubscriptionSalesFilter,
    recentSince: Date,
  ): Promise<SubscriptionSalesCounts> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const status = salesStatus(filter);
      const [row] = await tx
        .select({
          trialing: counted(status.trialing),
          active: counted(status.active),
          past_due: counted(status.past_due),
          ending: counted(status.ending),
          ended: counted(status.ended),
          endedRecently: counted(
            and(
              status.ended,
              gte(sql`coalesce(${subscriptions.endsAt}, ${subscriptions.updatedAt})`, recentSince),
            ),
          ),
        })
        .from(subscriptions)
        .where(salesScope(subscriptions, filter));
      return row ?? { trialing: 0, active: 0, past_due: 0, ending: 0, ended: 0, endedRecently: 0 };
    });
  }

  salesPurchases(criteria: PurchaseSalesCriteria): Promise<Purchase[]> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const rows = await tx
        .select()
        .from(purchases)
        .where(
          and(
            salesScope(purchases, criteria),
            criteria.status === undefined ? undefined : eq(purchases.status, criteria.status),
            criteria.before === undefined ? undefined : lt(purchases.id, criteria.before),
          ),
        )
        .orderBy(desc(purchases.id))
        .limit(criteria.limit);
      return rows.map(toPurchase);
    });
  }

  salesPurchaseCounts(filter: SalesScope, recentSince: Date): Promise<PurchaseSalesCounts> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const [row] = await tx
        .select({
          completed: counted(eq(purchases.status, 'completed')),
          refunded: counted(eq(purchases.status, 'refunded')),
          purchasedRecently: counted(gte(purchases.purchasedAt, recentSince)),
        })
        .from(purchases)
        .where(salesScope(purchases, filter));
      return row ?? { completed: 0, refunded: 0, purchasedRecently: 0 };
    });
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

  async holdingsOfRevisions(
    revisionIds: string[],
  ): Promise<{ subscriptions: Subscription[]; purchases: Purchase[] }> {
    if (revisionIds.length === 0) {
      return { subscriptions: [], purchases: [] };
    }
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const [subscriptionRows, purchaseRows] = await Promise.all([
        tx
          .select()
          .from(subscriptions)
          .where(
            and(
              inArray(subscriptions.revisionId, revisionIds),
              not(eq(subscriptions.status, 'ended')),
            ),
          )
          .orderBy(asc(subscriptions.id)),
        tx
          .select()
          .from(purchases)
          .where(and(inArray(purchases.revisionId, revisionIds), eq(purchases.status, 'completed')))
          .orderBy(asc(purchases.id)),
      ]);
      return {
        subscriptions: subscriptionRows.map(toSubscription),
        purchases: purchaseRows.map(toPurchase),
      };
    });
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

  async productCustomerCounts(productId: string, now: Date): Promise<ProductCustomerCounts> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const live = and(
        eq(subscriptions.productId, productId),
        not(eq(subscriptions.status, 'ended')),
        or(isNull(subscriptions.endsAt), gt(subscriptions.endsAt, now)),
      );
      const completed = and(eq(purchases.productId, productId), eq(purchases.status, 'completed'));
      const [subscriptionRows, purchaseRows, subscriptionOwners, purchaseOwners, scheduledRows] =
        await Promise.all([
          tx
            .select({
              revisionId: subscriptions.revisionId,
              priceId: subscriptions.priceId,
              count: sql<number>`count(*)::int`,
              quantity: sql<number>`coalesce(sum(${subscriptions.quantity}), 0)::int`,
            })
            .from(subscriptions)
            .where(live)
            .groupBy(subscriptions.revisionId, subscriptions.priceId),
          tx
            .select({
              revisionId: purchases.revisionId,
              priceId: purchases.priceId,
              count: sql<number>`count(*)::int`,
              quantity: sql<number>`coalesce(sum(${purchases.quantity}), 0)::int`,
            })
            .from(purchases)
            .where(completed)
            .groupBy(purchases.revisionId, purchases.priceId),
          tx
            .selectDistinct({
              revisionId: subscriptions.revisionId,
              organizationId: subscriptions.organizationId,
            })
            .from(subscriptions)
            .where(live),
          tx
            .selectDistinct({
              revisionId: purchases.revisionId,
              organizationId: purchases.organizationId,
            })
            .from(purchases)
            .where(completed),
          tx
            .select({
              revisionId: sql<string>`${subscriptions.pendingChange}->>'revisionId'`,
              subscriptions: sql<number>`count(*)::int`,
            })
            .from(subscriptions)
            .where(
              and(
                not(eq(subscriptions.status, 'ended')),
                or(isNull(subscriptions.endsAt), gt(subscriptions.endsAt, now)),
                sql`${subscriptions.pendingChange}->>'productId' = ${productId}`,
              ),
            )
            .groupBy(sql`1`),
        ]);
      return gatherCustomerCounts(
        subscriptionRows,
        purchaseRows,
        [...subscriptionOwners, ...purchaseOwners],
        scheduledRows,
      );
    });
  }

  async organizationsWithDueSubscriptions(now: Date, limit: number): Promise<string[]> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const rows = await tx
        .select({ organizationId: subscriptions.organizationId })
        .from(subscriptions)
        .where(
          and(
            lte(subscriptions.currentPeriodEnd, now),
            eq(subscriptions.management, 'AUTONOMOUS'),
            not(eq(subscriptions.status, 'ended')),
          ),
        )
        .groupBy(subscriptions.organizationId)
        .orderBy(sql`min(${subscriptions.currentPeriodEnd})`, asc(subscriptions.organizationId))
        .limit(limit);
      return rows.map((row) => row.organizationId);
    });
  }

  private commerce(tx: DatabaseTransaction, organizationId: string): OrganizationCommerce {
    return {
      lookups: {
        products: new PostgresProductRepository(tx),
        revisions: new PostgresProductRevisionRepository(tx),
        prices: new PostgresPriceRepository(tx),
        groups: new PostgresProductGroupRepository(tx),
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
      liveSubscriptionsPage: async (request) => {
        const rows = await this.subscriptionsByAge.readTable(tx, request, {
          table: subscriptions,
          id: subscriptions.id,
          scope: and(
            eq(subscriptions.organizationId, organizationId),
            // What `Subscription.isLive` says.
            ne(subscriptions.status, 'ended'),
          ),
        });
        return rows.map(({ item, key }) => ({ item: toSubscription(item), key }));
      },
      purchasesPage: async (request) => {
        const rows = await this.purchasesByAge.readTable(tx, request, {
          table: purchases,
          id: purchases.id,
          scope: eq(purchases.organizationId, organizationId),
        });
        return rows.map(({ item, key }) => ({ item: toPurchase(item), key }));
      },
      allocationsInForcePage: async (now, request) => {
        const rows = await this.allocationsByPeriod.readTable(tx, request, {
          table: catalogAllocations,
          id: catalogAllocations.id,
          scope: and(
            eq(catalogAllocations.organizationId, organizationId),
            lte(catalogAllocations.periodStart, now),
            or(isNull(catalogAllocations.periodEnd), gt(catalogAllocations.periodEnd, now)),
            or(isNull(catalogAllocations.expiresAt), gt(catalogAllocations.expiresAt, now)),
          ),
        });
        return rows.map(({ item, key }) => ({ item: toAllocation(item), key }));
      },
      insertSubscription: async (subscription) => {
        await tx.insert(subscriptions).values(toSubscriptionRow(subscription));
        await this.events.record(
          tx,
          subscriptionEvents(null, subscription.toState(), this.clock()),
        );
      },
      saveSubscription: async (subscription) => {
        const { id, ...row } = toSubscriptionRow(subscription);
        const [before] = await tx.select().from(subscriptions).where(eq(subscriptions.id, id));
        await tx.update(subscriptions).set(row).where(eq(subscriptions.id, id));
        if (before) {
          await this.events.record(
            tx,
            subscriptionEvents(
              toSubscription(before).toState(),
              subscription.toState(),
              this.clock(),
            ),
          );
        }
      },
      insertPurchase: async (purchase) => {
        await tx.insert(purchases).values(purchase.toState());
        await this.events.record(tx, purchaseEvents(null, purchase.toState(), this.clock()));
      },
      savePurchase: async (purchase) => {
        const { id, ...state } = purchase.toState();
        const [before] = await tx.select().from(purchases).where(eq(purchases.id, id));
        await tx.update(purchases).set(state).where(eq(purchases.id, id));
        if (before) {
          await this.events.record(
            tx,
            purchaseEvents(toPurchase(before).toState(), purchase.toState(), this.clock()),
          );
        }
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
          .onConflictDoNothing({
            target: [catalogAllocations.applicationId, catalogAllocations.idempotencyKey],
          });
      },
    };
  }
}

// Rows matching a condition, counted in the same scan.
function counted(condition: SQL | undefined) {
  return sql<number>`(count(*) filter (where ${condition}))::int`;
}

// The product, organizations and creation dates a Sales list is restricted to.
function salesScope(
  table: typeof subscriptions | typeof purchases,
  scope: SalesScope,
): SQL | undefined {
  return and(
    scope.productId === undefined ? undefined : eq(table.productId, scope.productId),
    scope.organizationIds === undefined
      ? undefined
      : scope.organizationIds.length === 0
        ? sql`false`
        : inArray(table.organizationId, scope.organizationIds),
    scope.from === undefined ? undefined : gte(table.createdAt, scope.from),
    scope.to === undefined ? undefined : lt(table.createdAt, scope.to),
  );
}

// The Sales statuses, exclusive: ended (also a cancelled subscription past its end, before its
// lazy renewal records it), then past due, ending, trialing (#240), active.
function salesStatus(
  filter: SubscriptionSalesFilter,
): Record<SalesSubscriptionStatus, SQL | undefined> {
  const ended = or(
    eq(subscriptions.status, 'ended'),
    and(isNotNull(subscriptions.endsAt), lte(subscriptions.endsAt, filter.now)),
  );
  const pastDue =
    filter.pastDueIds.length === 0 ? sql`false` : inArray(subscriptions.id, filter.pastDueIds);
  const notEnded = not(ended ?? sql`false`);
  const live = and(notEnded, not(pastDue));
  const trial = and(
    isNotNull(subscriptions.trialEndsAt),
    gt(subscriptions.trialEndsAt, filter.now),
  );
  return {
    ended,
    past_due: and(notEnded, pastDue),
    ending: and(live, isNotNull(subscriptions.endsAt)),
    trialing: and(live, isNull(subscriptions.endsAt), trial),
    active: and(live, isNull(subscriptions.endsAt), not(trial ?? sql`false`)),
  };
}

// Gathers the grouped rows of productCustomerCounts: organizations are distinct per revision and
// over the whole product, whether they subscribe or bought.
function gatherCustomerCounts(
  subscriptionRows: Omit<ProductHoldingCount, 'kind'>[],
  purchaseRows: Omit<ProductHoldingCount, 'kind'>[],
  owners: { revisionId: string; organizationId: string }[],
  scheduledByRevision: { revisionId: string; subscriptions: number }[],
): ProductCustomerCounts {
  const byRevision = new Map<string, Set<string>>();
  for (const { revisionId, organizationId } of owners) {
    byRevision.set(revisionId, (byRevision.get(revisionId) ?? new Set()).add(organizationId));
  }
  return {
    holdings: [
      ...subscriptionRows.map((row) => ({ ...row, kind: 'subscription' as const })),
      ...purchaseRows.map((row) => ({ ...row, kind: 'purchase' as const })),
    ],
    organizationsByRevision: [...byRevision].map(([revisionId, organizations]) => ({
      revisionId,
      organizations: organizations.size,
    })),
    scheduledByRevision,
    organizations: new Set(owners.map((owner) => owner.organizationId)).size,
  };
}
