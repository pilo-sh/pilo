import type {
  OrganizationMrr,
  OrganizationRankCriteria,
  OrganizationRevenue,
  RevenueReader,
} from './billing.types.js';

// The MRR of organizations now, per currency, from the revenue journal (#189: the admin
// organizations list).
export class ListOrganizationMrr {
  constructor(private readonly reader: RevenueReader) {}

  execute(organizationIds: string[]): Promise<OrganizationMrr[]> {
    return this.reader.organizationMrr([...new Set(organizationIds)]);
  }

  // The organizations with the most MRR or revenue in a currency (#532: the list's sort).
  rank(criteria: OrganizationRankCriteria): Promise<OrganizationMrr[]> {
    return this.reader.rankOrganizations(criteria);
  }

  // Collected since the start (#215: the admin's customer detail).
  revenue(organizationId: string): Promise<OrganizationRevenue[]> {
    return this.reader.organizationRevenue(organizationId);
  }
}
