import { and, eq, gt, inArray, isNull, ne, or, type SQL } from 'drizzle-orm';
import { type Database, withTenantContext } from '@pilo/database';
import type {
  CustomerCommerceReader,
  PaidSubscriptionLine,
  PrimaryProductLine,
} from '../application/catalog.types.js';
import { catalogProducts, catalogSettings, purchases, subscriptions } from './catalog.schema.js';

// Cross-organization reads for the admin organizations list (docs/SECURITY.md → Cross-tenant
// operations).
export class PostgresCustomerCommerceReader implements CustomerCommerceReader {
  constructor(private readonly db: Database) {}

  paidSubscriptions(now: Date, organizationIds?: string[]): Promise<PaidSubscriptionLine[]> {
    return withTenantContext(this.db, { crossTenant: true }, (tx) =>
      tx
        .select({
          id: subscriptions.id,
          organizationId: subscriptions.organizationId,
          endsAt: subscriptions.endsAt,
        })
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.management, 'BILLING'),
            live(now),
            organizationIds === undefined
              ? undefined
              : inArray(subscriptions.organizationId, organizationIds),
          ),
        ),
    );
  }

  primaryProducts(organizationIds: string[], now: Date): Promise<PrimaryProductLine[]> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const [settings] = await tx
        .select({ primaryGroupId: catalogSettings.primaryGroupId })
        .from(catalogSettings);
      const groupId = settings?.primaryGroupId ?? null;
      if (groupId === null || organizationIds.length === 0) {
        return [];
      }
      const product = { key: catalogProducts.key, name: catalogProducts.name };
      const [subscribed, purchased] = await Promise.all([
        tx
          .select({
            organizationId: subscriptions.organizationId,
            since: subscriptions.startedAt,
            ...product,
          })
          .from(subscriptions)
          .innerJoin(catalogProducts, eq(catalogProducts.id, subscriptions.productId))
          .where(
            and(
              eq(catalogProducts.groupId, groupId),
              inArray(subscriptions.organizationId, organizationIds),
              live(now),
            ),
          ),
        tx
          .select({
            organizationId: purchases.organizationId,
            since: purchases.purchasedAt,
            ...product,
          })
          .from(purchases)
          .innerJoin(catalogProducts, eq(catalogProducts.id, purchases.productId))
          .where(
            and(
              eq(catalogProducts.groupId, groupId),
              inArray(purchases.organizationId, organizationIds),
              eq(purchases.status, 'completed'),
            ),
          ),
      ]);
      return [
        ...subscribed.map((line) => Object.assign(line, { origin: 'subscription' as const })),
        ...purchased.map((line) => Object.assign(line, { origin: 'purchase' as const })),
      ];
    });
  }
}

// Not ended: also a cancelled subscription past its end, before its lazy renewal records it.
function live(now: Date): SQL | undefined {
  return and(
    ne(subscriptions.status, 'ended'),
    or(isNull(subscriptions.endsAt), gt(subscriptions.endsAt, now)),
  );
}
