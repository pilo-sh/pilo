import { and, eq, gt, gte, inArray, lt, ne, type SQL, sql } from 'drizzle-orm';
import { type Database, withTenantContext } from '@pilo/database';
import type {
  AnalyticsBucket,
  AnalyticsPrices,
  CheckoutTotal,
  Money,
  OrganizationMrr,
  OrganizationRankCriteria,
  OrganizationRevenue,
  RevenueBucketTotal,
  RevenueReader,
  RevenueTotal,
} from '../application/billing.types.js';
import {
  billingCheckouts,
  billingPurchases,
  billingRevenueEntries,
  billingSubscriptions,
} from './billing.schema.js';

// The catalog price a journal entry counts for (#543): its subscription's current price, else
// the price of the checkout that started it (a purchase's, or a subscription's without a price).
function entryPrice(): SQL {
  return sql`coalesce(
  (select ${billingSubscriptions.catalogPriceId} from ${billingSubscriptions}
    where ${billingSubscriptions.id} = ${billingRevenueEntries.billingSubscriptionId}),
  (select ${billingCheckouts.catalogPriceId} from ${billingCheckouts}
    where ${billingCheckouts.id} = coalesce(
      (select ${billingPurchases.checkoutId} from ${billingPurchases}
        where ${billingPurchases.id} = ${billingRevenueEntries.billingPurchaseId}),
      (select ${billingSubscriptions.checkoutId} from ${billingSubscriptions}
        where ${billingSubscriptions.id} = ${billingRevenueEntries.billingSubscriptionId})))
)`;
}

// Entries of these prices only; every entry without a filter.
function ofPrices(prices: AnalyticsPrices | undefined): SQL | undefined {
  return prices ? inArray(entryPrice(), prices) : undefined;
}

// Cross-organization reads of the revenue journal and the checkouts, for the admin analytics
// (docs/SECURITY.md → Cross-tenant operations). Aggregated in the database: never row by row.
export class PostgresRevenueReader implements RevenueReader {
  constructor(private readonly db: Database) {}

  revenueBefore(date: Date, prices?: AnalyticsPrices): Promise<RevenueTotal[]> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      return tx
        .select({
          kind: billingRevenueEntries.kind,
          currency: billingRevenueEntries.currency,
          count: sql<number>`count(*)::int`,
          mrrChange: sql<number>`coalesce(sum(${billingRevenueEntries.mrrChange}), 0)::int`,
        })
        .from(billingRevenueEntries)
        .where(and(lt(billingRevenueEntries.occurredAt, date), ofPrices(prices)))
        .groupBy(billingRevenueEntries.kind, billingRevenueEntries.currency);
    });
  }

  revenueBuckets(
    from: Date,
    to: Date,
    bucket: AnalyticsBucket,
    prices?: AnalyticsPrices,
  ): Promise<RevenueBucketTotal[]> {
    const start = sql<Date>`date_trunc(${bucket}, ${billingRevenueEntries.occurredAt}, 'UTC')`;
    const change = billingRevenueEntries.mrrChange;
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const rows = await tx
        .select({
          bucket: start,
          kind: billingRevenueEntries.kind,
          currency: billingRevenueEntries.currency,
          count: sql<number>`count(*)::int`,
          collected: sql<number>`coalesce(sum(${billingRevenueEntries.collected}), 0)::int`,
          mrrChange: sql<number>`coalesce(sum(${change}), 0)::int`,
          mrrUp: sql<number>`coalesce(sum(greatest(${change}, 0)), 0)::int`,
          mrrDown: sql<number>`coalesce(sum(greatest(-${change}, 0)), 0)::int`,
        })
        .from(billingRevenueEntries)
        .where(
          and(
            gte(billingRevenueEntries.occurredAt, from),
            lt(billingRevenueEntries.occurredAt, to),
            ofPrices(prices),
          ),
        )
        // By position: the bucket's parameters are bound again in a GROUP BY expression.
        .groupBy(sql.raw('1'), sql.raw('2'), sql.raw('3'));
      for (const row of rows) {
        row.bucket = new Date(row.bucket);
      }
      return rows;
    });
  }

  payingOrganizations(prices?: AnalyticsPrices): Promise<{ currency: string; count: number }[]> {
    const filter = ofPrices(prices);
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const { rows } = await tx.execute<{ currency: string; count: number }>(sql`
        select currency, count(distinct organization_id)::int as count
        from (
          select organization_id, billing_subscription_id, currency
          from ${billingRevenueEntries}
          where billing_subscription_id is not null
            and kind in ('SUBSCRIPTION_STARTED', 'SUBSCRIPTION_ENDED')
            ${filter ? sql`and ${filter}` : sql``}
          group by organization_id, billing_subscription_id, currency
          having count(*) filter (where kind = 'SUBSCRIPTION_STARTED')
               > count(*) filter (where kind = 'SUBSCRIPTION_ENDED')
        ) running
        group by currency`);
      return rows.map((row) => ({ currency: row.currency, count: Number(row.count) }));
    });
  }

  mrrAtRisk(prices?: AnalyticsPrices): Promise<Money[]> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const rows = await tx
        .select({
          currency: billingRevenueEntries.currency,
          amount: sql<number>`coalesce(sum(${billingRevenueEntries.mrrChange}), 0)::int`,
        })
        .from(billingRevenueEntries)
        .innerJoin(
          billingSubscriptions,
          eq(billingSubscriptions.id, billingRevenueEntries.billingSubscriptionId),
        )
        .where(
          and(
            eq(billingSubscriptions.cancelAtPeriodEnd, true),
            ne(billingSubscriptions.status, 'ENDED'),
            ofPrices(prices),
          ),
        )
        .groupBy(billingRevenueEntries.currency);
      return rows.filter((row) => row.amount !== 0);
    });
  }

  checkoutTotals(
    previousFrom: Date,
    from: Date,
    to: Date,
    prices?: AnalyticsPrices,
  ): Promise<CheckoutTotal[]> {
    const current = sql<boolean>`${billingCheckouts.createdAt} >= ${from}`;
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      return tx
        .select({
          current,
          status: billingCheckouts.status,
          currency: billingCheckouts.currency,
          count: sql<number>`count(*)::int`,
          amount: sql<number>`coalesce(sum(${billingCheckouts.amount}), 0)::int`,
        })
        .from(billingCheckouts)
        .where(
          and(
            gte(billingCheckouts.createdAt, previousFrom),
            lt(billingCheckouts.createdAt, to),
            prices ? inArray(billingCheckouts.catalogPriceId, prices) : undefined,
          ),
        )
        .groupBy(sql.raw('1'), sql.raw('2'), sql.raw('3'));
    });
  }

  organizationMrr(organizationIds: string[]): Promise<OrganizationMrr[]> {
    if (organizationIds.length === 0) {
      return Promise.resolve([]);
    }
    const amount = sql<number>`coalesce(sum(${billingRevenueEntries.mrrChange}), 0)::int`;
    return withTenantContext(this.db, { crossTenant: true }, (tx) =>
      tx
        .select({
          organizationId: billingRevenueEntries.organizationId,
          currency: billingRevenueEntries.currency,
          amount,
        })
        .from(billingRevenueEntries)
        .where(inArray(billingRevenueEntries.organizationId, organizationIds))
        .groupBy(billingRevenueEntries.organizationId, billingRevenueEntries.currency)
        .having(sql`sum(${billingRevenueEntries.mrrChange}) <> 0`)
        .orderBy(billingRevenueEntries.organizationId, billingRevenueEntries.currency),
    );
  }

  rankOrganizations(criteria: OrganizationRankCriteria): Promise<OrganizationMrr[]> {
    const column =
      criteria.by === 'MRR' ? billingRevenueEntries.mrrChange : billingRevenueEntries.collected;
    const amount = sql<number>`coalesce(sum(${column}), 0)::int`;
    return withTenantContext(this.db, { crossTenant: true }, (tx) =>
      tx
        .select({
          organizationId: billingRevenueEntries.organizationId,
          currency: billingRevenueEntries.currency,
          amount,
        })
        .from(billingRevenueEntries)
        .where(eq(billingRevenueEntries.currency, criteria.currency))
        .groupBy(billingRevenueEntries.organizationId, billingRevenueEntries.currency)
        .having(sql`sum(${column}) > 0`)
        .orderBy(sql`sum(${column}) desc`, billingRevenueEntries.organizationId)
        .limit(criteria.limit),
    );
  }

  organizationRevenue(organizationId: string): Promise<OrganizationRevenue[]> {
    return withTenantContext(this.db, { organizationId }, (tx) =>
      tx
        .select({
          currency: billingRevenueEntries.currency,
          amount: sql<number>`coalesce(sum(${billingRevenueEntries.collected}), 0)::int`,
          payments: sql<number>`count(*)::int`,
        })
        .from(billingRevenueEntries)
        .where(
          and(
            eq(billingRevenueEntries.organizationId, organizationId),
            gt(billingRevenueEntries.collected, 0),
          ),
        )
        .groupBy(billingRevenueEntries.currency)
        .orderBy(billingRevenueEntries.currency),
    );
  }
}
