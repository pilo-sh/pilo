import type {
  Clock,
  CustomerCommerce,
  CustomerCommerceReader,
  CustomerCommerceScope,
  CustomerCommerceStatus,
  PaidSubscriptionLine,
  PaymentHealth,
} from './catalog.types.js';

// The commercial state of customers for the admin organizations list (#189): status and primary
// product, for a page of organizations, or the organizations of one status.
export class DescribeCustomersCommerce {
  constructor(
    private readonly reader: CustomerCommerceReader,
    private readonly payments: PaymentHealth,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async describe(organizationIds: string[]): Promise<CustomerCommerce[]> {
    const ids = [...new Set(organizationIds)];
    if (ids.length === 0) {
      return [];
    }
    const now = this.clock();
    const [statuses, products] = await Promise.all([
      this.statuses(now, ids),
      this.reader.primaryProducts(ids, now),
    ]);
    const primary = new Map<string, CustomerCommerce['primaryProduct']>();
    // A subscription first, then the latest.
    for (const line of products.toSorted(
      (a, b) =>
        Number(a.origin === 'purchase') - Number(b.origin === 'purchase') ||
        b.since.getTime() - a.since.getTime(),
    )) {
      if (!primary.has(line.organizationId)) {
        primary.set(line.organizationId, { key: line.key, name: line.name });
      }
    }
    return ids.map((organizationId) => ({
      organizationId,
      status: statuses.get(organizationId) ?? 'FREE',
      primaryProduct: primary.get(organizationId) ?? null,
    }));
  }

  async scope(status: CustomerCommerceStatus): Promise<CustomerCommerceScope> {
    const statuses = await this.statuses(this.clock());
    if (status === 'FREE') {
      return { organizationIds: [...statuses.keys()], exclude: true };
    }
    return {
      organizationIds: [...statuses].flatMap(([id, one]) => (one === status ? [id] : [])),
      exclude: false,
    };
  }

  // SUBSCRIBED or AT_RISK for the organizations with a paid subscription; at risk when one of
  // them is past due or ends at its period end.
  private async statuses(
    now: Date,
    organizationIds?: string[],
  ): Promise<Map<string, CustomerCommerceStatus>> {
    const [lines, pastDue] = await Promise.all([
      this.reader.paidSubscriptions(now, organizationIds),
      this.payments.pastDue(),
    ]);
    const pastDueIds = new Set(pastDue.map((entry) => entry.subscriptionId));
    const statuses = new Map<string, CustomerCommerceStatus>();
    for (const line of lines) {
      if (statuses.get(line.organizationId) !== 'AT_RISK') {
        statuses.set(line.organizationId, atRisk(line, pastDueIds) ? 'AT_RISK' : 'SUBSCRIBED');
      }
    }
    return statuses;
  }
}

function atRisk(line: PaidSubscriptionLine, pastDueIds: Set<string>): boolean {
  return line.endsAt !== null || pastDueIds.has(line.id);
}
