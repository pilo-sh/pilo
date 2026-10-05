import { and, eq, sql } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  withTenantContext,
} from '@pilo-platform/database';
import type { OrganizationSales, SalesStore } from '../application/billing.types.js';
import { BillingPurchase } from '../domain/billing-purchase.js';
import type { BillingCustomerState } from '../domain/billing.types.js';
import { Checkout } from '../domain/checkout.js';
import { SALES_LOCK_NAMESPACE } from './billing.constants.js';
import { billingCheckouts, billingCustomers, billingPurchases } from './billing.schema.js';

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
    };
  }
}
