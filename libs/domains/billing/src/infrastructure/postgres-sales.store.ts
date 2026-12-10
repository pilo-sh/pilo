import { and, asc, desc, eq, gte, inArray, isNotNull, lt, min, type SQL, sql } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  Keyset,
  withTenantContext,
  withoutApplication,
} from '@pilo/database';
import type {
  CheckoutSalesCounts,
  CheckoutSalesCriteria,
  CheckoutSalesScope,
  DiscountedSubscription,
  OrganizationSales,
  PastDueSubscription,
  SalesStore,
} from '../application/billing.types.js';
import { BillingPurchase } from '../domain/billing-purchase.js';
import { BillingSubscription } from '../domain/billing-subscription.js';
import { ScheduledAction } from '../domain/scheduled-action.js';
import type {
  BillingCustomerState,
  DiscountState,
  SubscriptionDiscount,
} from '../domain/billing.types.js';
import { Checkout } from '../domain/checkout.js';
import { billingSubscriptionEvents, checkoutEvents } from '../domain/outbound-events.js';
import { SALES_LOCK_NAMESPACE } from './billing.constants.js';
import type { BillingEventWriter, BillingSubscriptionRow } from './billing.types.js';
import {
  billingCheckouts,
  billingCustomers,
  billingDiscounts,
  billingPromotionCodes,
  billingPurchases,
  billingRedemptions,
  billingRevenueEntries,
  billingScheduledActions,
  billingSubscriptions,
} from './billing.schema.js';

// Saving a checkout or a subscription also writes the events its transition reports, in the
// same transaction (ADR-018 § 3).
export class PostgresSalesStore implements SalesStore {
  // Oldest first, as `listSubscriptions`; the id settles what that order left open.
  private readonly subscriptionsByAge = new Keyset([
    { column: billingSubscriptions.createdAt, kind: 'instant' },
    { column: billingSubscriptions.id, kind: 'text' },
  ]);

  constructor(
    private readonly db: Database,
    private readonly events: BillingEventWriter,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  // Organization context, and a transaction-scoped advisory lock on the organization's sales.
  forOrganization<T>(
    organizationId: string,
    work: (sales: OrganizationSales) => Promise<T>,
  ): Promise<T> {
    return withTenantContext(this.db, { organizationId }, async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`${SALES_LOCK_NAMESPACE}${organizationId}`}, 0))`,
      );
      return work(this.sales(tx, organizationId));
    });
  }

  async organizationOfSubscription(
    providerConfigurationId: string,
    externalSubscriptionId: string,
  ): Promise<string | null> {
    const [row] = await withTenantContext(this.db, { crossTenant: true }, (tx) =>
      tx
        .select({ organizationId: billingSubscriptions.organizationId })
        .from(billingSubscriptions)
        .where(
          and(
            eq(billingSubscriptions.providerConfigurationId, providerConfigurationId),
            eq(billingSubscriptions.externalSubscriptionId, externalSubscriptionId),
          ),
        ),
    );
    return row?.organizationId ?? null;
  }

  async pastDueSubscriptions(): Promise<PastDueSubscription[]> {
    const rows = await withTenantContext(this.db, { crossTenant: true }, (tx) =>
      tx
        .select({
          organizationId: billingSubscriptions.organizationId,
          catalogSubscriptionId: billingSubscriptions.catalogSubscriptionId,
          graceEndsAt: min(billingScheduledActions.executeAt),
        })
        .from(billingSubscriptions)
        .leftJoin(
          billingScheduledActions,
          and(
            eq(billingScheduledActions.billingSubscriptionId, billingSubscriptions.id),
            eq(billingScheduledActions.type, 'PAYMENT_GRACE_EXPIRED'),
            eq(billingScheduledActions.status, 'PENDING'),
          ),
        )
        .where(
          and(
            eq(billingSubscriptions.status, 'PAST_DUE'),
            isNotNull(billingSubscriptions.catalogSubscriptionId),
          ),
        )
        .groupBy(
          billingSubscriptions.id,
          billingSubscriptions.organizationId,
          billingSubscriptions.catalogSubscriptionId,
        ),
    );
    return rows.flatMap((row) =>
      row.catalogSubscriptionId
        ? [
            {
              organizationId: row.organizationId,
              catalogSubscriptionId: row.catalogSubscriptionId,
              graceEndsAt: row.graceEndsAt,
            },
          ]
        : [],
    );
  }

  discountedSubscriptions(catalogSubscriptionIds: string[]): Promise<DiscountedSubscription[]> {
    if (catalogSubscriptionIds.length === 0) {
      return Promise.resolve([]);
    }
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const rows = await tx
        .select({
          subscription: billingSubscriptions,
          promotionCode: billingCheckouts.promotionCode,
        })
        .from(billingSubscriptions)
        .innerJoin(billingCheckouts, eq(billingCheckouts.id, billingSubscriptions.checkoutId))
        .where(
          and(
            inArray(billingSubscriptions.catalogSubscriptionId, catalogSubscriptionIds),
            isNotNull(billingSubscriptions.discountId),
          ),
        );
      return rows.map((row) => ({
        subscription: toBillingSubscription(row.subscription),
        promotionCode: row.promotionCode,
      }));
    });
  }

  salesCheckouts(criteria: CheckoutSalesCriteria): Promise<Checkout[]> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const rows = await tx
        .select()
        .from(billingCheckouts)
        .where(
          and(
            checkoutScope(criteria),
            criteria.status === undefined
              ? undefined
              : eq(billingCheckouts.status, criteria.status),
            criteria.before === undefined ? undefined : lt(billingCheckouts.id, criteria.before),
          ),
        )
        .orderBy(desc(billingCheckouts.id))
        .limit(criteria.limit);
      return rows.map((row) => Checkout.restore(withoutApplication(row)));
    });
  }

  salesCheckoutCounts(scope: CheckoutSalesScope): Promise<CheckoutSalesCounts> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const [row] = await tx
        .select({
          pending: counted(eq(billingCheckouts.status, 'PENDING')),
          paid: counted(eq(billingCheckouts.status, 'PAID')),
          failed: counted(eq(billingCheckouts.status, 'FAILED')),
          expired: counted(eq(billingCheckouts.status, 'EXPIRED')),
        })
        .from(billingCheckouts)
        .where(checkoutScope(scope));
      return row ?? { pending: 0, paid: 0, failed: 0, expired: 0 };
    });
  }

  async organizationOfSession(
    providerConfigurationId: string,
    externalSessionId: string,
  ): Promise<string | null> {
    const [row] = await withTenantContext(this.db, { crossTenant: true }, (tx) =>
      tx
        .select({ organizationId: billingCheckouts.organizationId })
        .from(billingCheckouts)
        .where(
          and(
            eq(billingCheckouts.providerConfigurationId, providerConfigurationId),
            eq(billingCheckouts.externalSessionId, externalSessionId),
          ),
        ),
    );
    return row?.organizationId ?? null;
  }

  private sales(tx: DatabaseTransaction, organizationId: string): OrganizationSales {
    return {
      customer: async (providerConfigurationId) => {
        const [row] = await tx
          .select()
          .from(billingCustomers)
          .where(
            and(
              eq(billingCustomers.organizationId, organizationId),
              eq(billingCustomers.providerConfigurationId, providerConfigurationId),
            ),
          );
        return row ?? null;
      },
      insertCustomer: async (customer: BillingCustomerState) => {
        await tx.insert(billingCustomers).values(customer).onConflictDoNothing();
        const [row] = await tx
          .select()
          .from(billingCustomers)
          .where(
            and(
              eq(billingCustomers.organizationId, organizationId),
              eq(billingCustomers.providerConfigurationId, customer.providerConfigurationId),
            ),
          );
        return row!;
      },
      insertCheckout: async (checkout) => {
        await tx.insert(billingCheckouts).values(checkout.toState());
      },
      saveCheckout: async (checkout) => {
        const { id, ...state } = checkout.toState();
        const [before] = await tx
          .select()
          .from(billingCheckouts)
          .where(eq(billingCheckouts.id, id));
        await tx.update(billingCheckouts).set(state).where(eq(billingCheckouts.id, id));
        if (before) {
          await this.events.record(tx, checkoutEvents(before, checkout.toState(), this.clock()));
        }
        // Its redemption: counted for good once paid, its place freed once failed or expired.
        if (state.promotionCodeId !== null && state.status === 'PAID') {
          await tx
            .update(billingRedemptions)
            .set({ status: 'REDEEMED', updatedAt: state.updatedAt })
            .where(eq(billingRedemptions.checkoutId, id));
        } else if (state.promotionCodeId !== null && state.status !== 'PENDING') {
          await tx
            .delete(billingRedemptions)
            .where(
              and(eq(billingRedemptions.checkoutId, id), eq(billingRedemptions.status, 'RESERVED')),
            );
        }
      },
      lockPromotion: async (discountId, promotionCodeId) => {
        const [discount] = await tx
          .select()
          .from(billingDiscounts)
          .where(eq(billingDiscounts.id, discountId))
          .for('update');
        const [code] = await tx
          .select()
          .from(billingPromotionCodes)
          .where(eq(billingPromotionCodes.id, promotionCodeId))
          .for('update');
        if (!discount || !code) {
          return null;
        }
        // Every redemption of the code is one of its discount's.
        const [usage] = await tx
          .select({
            discount: sql<number>`count(*)::int`,
            code: counted(eq(billingRedemptions.promotionCodeId, promotionCodeId)),
          })
          .from(billingRedemptions)
          .where(eq(billingRedemptions.discountId, discountId));
        return {
          discount: discount as DiscountState,
          code,
          usage: { discount: usage?.discount ?? 0, code: usage?.code ?? 0 },
        };
      },
      insertRedemption: async (redemption) => {
        await tx.insert(billingRedemptions).values(redemption);
      },
      findCheckout: async (id) => {
        const [row] = await tx
          .select()
          .from(billingCheckouts)
          .where(
            and(eq(billingCheckouts.organizationId, organizationId), eq(billingCheckouts.id, id)),
          );
        return row ? Checkout.restore(withoutApplication(row)) : null;
      },
      findCheckoutBySession: async (providerConfigurationId, externalSessionId) => {
        const [row] = await tx
          .select()
          .from(billingCheckouts)
          .where(
            and(
              eq(billingCheckouts.organizationId, organizationId),
              eq(billingCheckouts.providerConfigurationId, providerConfigurationId),
              eq(billingCheckouts.externalSessionId, externalSessionId),
            ),
          );
        return row ? Checkout.restore(withoutApplication(row)) : null;
      },
      purchaseOfCheckout: async (checkoutId) => {
        const [row] = await tx
          .select()
          .from(billingPurchases)
          .where(eq(billingPurchases.checkoutId, checkoutId));
        return row ? BillingPurchase.restore(withoutApplication(row)) : null;
      },
      insertPurchase: async (purchase) => {
        await tx.insert(billingPurchases).values(purchase.toState());
      },
      savePurchase: async (purchase) => {
        const { id, ...state } = purchase.toState();
        await tx.update(billingPurchases).set(state).where(eq(billingPurchases.id, id));
      },
      subscriptionOfCheckout: async (checkoutId) => {
        const [row] = await tx
          .select()
          .from(billingSubscriptions)
          .where(eq(billingSubscriptions.checkoutId, checkoutId));
        return row ? toBillingSubscription(row) : null;
      },
      findSubscription: async (id) => {
        const [row] = await tx
          .select()
          .from(billingSubscriptions)
          .where(
            and(
              eq(billingSubscriptions.organizationId, organizationId),
              eq(billingSubscriptions.id, id),
            ),
          );
        return row ? toBillingSubscription(row) : null;
      },
      findSubscriptionByExternal: async (providerConfigurationId, externalSubscriptionId) => {
        const [row] = await tx
          .select()
          .from(billingSubscriptions)
          .where(
            and(
              eq(billingSubscriptions.organizationId, organizationId),
              eq(billingSubscriptions.providerConfigurationId, providerConfigurationId),
              eq(billingSubscriptions.externalSubscriptionId, externalSubscriptionId),
            ),
          );
        return row ? toBillingSubscription(row) : null;
      },
      listSubscriptions: async () =>
        (
          await tx
            .select()
            .from(billingSubscriptions)
            .where(eq(billingSubscriptions.organizationId, organizationId))
            .orderBy(asc(billingSubscriptions.createdAt))
        ).map((row) => toBillingSubscription(row)),
      subscriptionsPage: async (request) => {
        const rows = await this.subscriptionsByAge.readTable(tx, request, {
          table: billingSubscriptions,
          id: billingSubscriptions.id,
          scope: eq(billingSubscriptions.organizationId, organizationId),
        });
        return rows.map(({ item, key }) => ({ item: toBillingSubscription(item), key }));
      },
      insertSubscription: async (subscription) => {
        await tx.insert(billingSubscriptions).values(toSubscriptionRow(subscription));
      },
      saveSubscription: async (subscription) => {
        const { id, ...row } = toSubscriptionRow(subscription);
        const [before] = await tx
          .select()
          .from(billingSubscriptions)
          .where(eq(billingSubscriptions.id, id));
        await tx.update(billingSubscriptions).set(row).where(eq(billingSubscriptions.id, id));
        if (before) {
          await this.events.record(
            tx,
            billingSubscriptionEvents(
              toBillingSubscription(before).toState(),
              subscription.toState(),
              this.clock(),
            ),
          );
        }
      },
      insertAction: async (action) => {
        const inserted = await tx
          .insert(billingScheduledActions)
          .values(action.toState())
          .onConflictDoNothing()
          .returning({ id: billingScheduledActions.id });
        return inserted.length > 0;
      },
      findAction: async (id) => {
        const [row] = await tx
          .select()
          .from(billingScheduledActions)
          .where(
            and(
              eq(billingScheduledActions.organizationId, organizationId),
              eq(billingScheduledActions.id, id),
            ),
          );
        return row ? ScheduledAction.restore(withoutApplication(row)) : null;
      },
      pendingActions: async (billingSubscriptionId) =>
        (
          await tx
            .select()
            .from(billingScheduledActions)
            .where(
              and(
                eq(billingScheduledActions.billingSubscriptionId, billingSubscriptionId),
                eq(billingScheduledActions.status, 'PENDING'),
              ),
            )
        ).map((row) => ScheduledAction.restore(withoutApplication(row))),
      recordRevenue: async (entries) => {
        if (entries.length > 0) {
          await tx.insert(billingRevenueEntries).values(entries).onConflictDoNothing();
        }
      },
      saveAction: async (action) => {
        const { id, ...state } = action.toState();
        await tx
          .update(billingScheduledActions)
          .set(state)
          .where(eq(billingScheduledActions.id, id));
      },
    };
  }
}

function counted(condition: SQL) {
  return sql<number>`(count(*) filter (where ${condition}))::int`;
}

// The organizations (none for an empty search) and creation dates a Sales list of checkouts is
// restricted to.
function checkoutScope(scope: CheckoutSalesScope): SQL | undefined {
  return and(
    scope.organizationIds === undefined
      ? undefined
      : scope.organizationIds.length === 0
        ? sql`false`
        : inArray(billingCheckouts.organizationId, scope.organizationIds),
    scope.from === undefined ? undefined : gte(billingCheckouts.createdAt, scope.from),
    scope.to === undefined ? undefined : lt(billingCheckouts.createdAt, scope.to),
  );
}

// The pending change is stored as jsonb: its date as an ISO string. The discount is stored in
// columns.
function toSubscriptionRow(subscription: BillingSubscription) {
  const { pendingChange, discount, ...state } = subscription.toState();
  return {
    ...state,
    pendingChange: pendingChange
      ? { ...pendingChange, requestedAt: pendingChange.requestedAt.toISOString() }
      : null,
    discountId: discount?.discountId ?? null,
    discountPercentOff: discount?.percentOff ?? null,
    discountAmountOff: discount?.amountOff ?? null,
    discountCurrency: discount?.currency ?? null,
    discountEndsAt: discount?.endsAt ?? null,
  };
}

function toSubscriptionDiscount(row: BillingSubscriptionRow): SubscriptionDiscount | null {
  if (row.discountId === null) {
    return null;
  }
  const value =
    row.discountPercentOff === null
      ? { percentOff: null, amountOff: row.discountAmountOff!, currency: row.discountCurrency! }
      : { percentOff: row.discountPercentOff, amountOff: null, currency: null };
  return { discountId: row.discountId, ...value, endsAt: row.discountEndsAt };
}

function toBillingSubscription(row: BillingSubscriptionRow): BillingSubscription {
  const {
    pendingChange,
    discountId: _discountId,
    discountPercentOff: _percentOff,
    discountAmountOff: _amountOff,
    discountCurrency: _currency,
    discountEndsAt: _endsAt,
    ...state
  } = withoutApplication(row);
  return BillingSubscription.restore({
    ...state,
    pendingChange: pendingChange
      ? { ...pendingChange, requestedAt: new Date(pendingChange.requestedAt) }
      : null,
    discount: toSubscriptionDiscount(row),
  });
}
