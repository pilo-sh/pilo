import type { OrganizationMrr, OrganizationRevenue, RevenueReader } from './billing.types.js';

// The MRR of organizations now, per currency, from the revenue journal (#189: the admin
// organizations list).
export class ListOrganizationMrr {
  constructor(private readonly reader: RevenueReader) {}

  execute(organizationIds: string[]): Promise<OrganizationMrr[]> {
    return this.reader.organizationMrr([...new Set(organizationIds)]);
  }

  // Collected since the start (#215: the admin's customer detail).
  revenue(organizationId: string): Promise<OrganizationRevenue[]> {
    return this.reader.organizationRevenue(organizationId);
  }
}
