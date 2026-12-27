import type { ListOrganizationMrr } from '@pilo/billing';
import type { DescribeCustomersCommerce } from '@pilo/catalog';
import type {
  OrganizationCommerce,
  OrganizationCommerceDirectory,
  OrganizationCommerceStatus,
  OrganizationLifetimeRevenue,
} from '@pilo/organizations';

// Connects the admin organizations list and customer detail to catalog (status, primary product)
// and billing (MRR, revenue collected).
export class CommerceOrganizationDirectory implements OrganizationCommerceDirectory {
  constructor(
    private readonly customers: DescribeCustomersCommerce,
    private readonly mrr: ListOrganizationMrr,
  ) {}

  async commerceOf(organizationIds: string[]): Promise<Map<string, OrganizationCommerce>> {
    const [customers, amounts] = await Promise.all([
      this.customers.describe(organizationIds),
      this.mrr.execute(organizationIds),
    ]);
    const commerce = new Map<string, OrganizationCommerce>();
    for (const customer of customers) {
      commerce.set(customer.organizationId, {
        status: customer.status,
        primaryProduct: customer.primaryProduct,
        mrr: amounts
          .filter((amount) => amount.organizationId === customer.organizationId)
          .map(({ currency, amount }) => ({ currency, amount })),
      });
    }
    return commerce;
  }

  scope(
    status: OrganizationCommerceStatus,
  ): Promise<{ organizationIds: string[]; exclude: boolean }> {
    return this.customers.scope(status);
  }

  async rank(by: 'mrr' | 'revenue', currency: string, limit: number): Promise<string[]> {
    const ranked = await this.mrr.rank({
      by: by === 'mrr' ? 'MRR' : 'REVENUE',
      currency,
      limit,
    });
    return ranked.map((entry) => entry.organizationId);
  }

  revenueOf(organizationId: string): Promise<OrganizationLifetimeRevenue[]> {
    return this.mrr.revenue(organizationId);
  }
}
