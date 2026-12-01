import { and, asc, eq, isNotNull, min, sql } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  withTenantContext,
} from '@pilo-platform/database';
import type {
  OrganizationSales,
  PastDueSubscription,
  SalesStore,
} from '../application/billing.types.js';
import { BillingPurchase } from '../domain/billing-purchase.js';
import { BillingSubscription } from '../domain/billing-subscription.js';
import { ScheduledAction } from '../domain/scheduled-action.js';
import type { BillingCustomerState } from '../domain/billing.types.js';
import { Checkout } from '../domain/checkout.js';
import { SALES_LOCK_NAMESPACE } from './billing.constants.js';
import type { BillingSubscriptionRow } from './billing.types.js';
import {
  billingCheckouts,
  billingCustomers,
  billingPurchases,
  billingScheduledActions,
  billingSubscriptions,
} from './billing.schema.js';

export class PostgresSalesStore implements SalesStore {
  constructor(private readonly db: Database) {}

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
        await tx.update(billingCheckouts).set(state).where(eq(billingCheckouts.id, id));
      },
      findCheckout: async (id) => {
        const [row] = await tx
          .select()
          .from(billingCheckouts)
          .where(
            and(eq(billingCheckouts.organizationId, organizationId), eq(billingCheckouts.id, id)),
          );
        return row ? Checkout.restore(row) : null;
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
        return row ? Checkout.restore(row) : null;
      },
      purchaseOfCheckout: async (checkoutId) => {
        const [row] = await tx
          .select()
          .from(billingPurchases)
          .where(eq(billingPurchases.checkoutId, checkoutId));
        return row ? BillingPurchase.restore(row) : null;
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
      insertSubscription: async (subscription) => {
        await tx.insert(billingSubscriptions).values(toSubscriptionRow(subscription));
      },
      saveSubscription: async (subscription) => {
        const { id, ...row } = toSubscriptionRow(subscription);
        await tx.update(billingSubscriptions).set(row).where(eq(billingSubscriptions.id, id));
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
        return row ? ScheduledAction.restore(row) : null;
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
        ).map((row) => ScheduledAction.restore(row)),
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

// The pending change is stored as jsonb: its date as an ISO string.
function toSubscriptionRow(subscription: BillingSubscription) {
  const { pendingChange, ...state } = subscription.toState();
  return {
    ...state,
    pendingChange: pendingChange
      ? { ...pendingChange, requestedAt: pendingChange.requestedAt.toISOString() }
      : null,
  };
}

function toBillingSubscription(row: BillingSubscriptionRow): BillingSubscription {
  const { pendingChange, ...state } = row;
  return BillingSubscription.restore({
    ...state,
    pendingChange: pendingChange
      ? { ...pendingChange, requestedAt: new Date(pendingChange.requestedAt) }
      : null,
  });
}
