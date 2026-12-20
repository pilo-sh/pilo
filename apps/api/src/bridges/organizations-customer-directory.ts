import type { BillingCustomerDirectory } from '@pilo/billing';
import type { CatalogCustomerDirectory, CatalogOrganizationLabel } from '@pilo/catalog';
import type { ListOrganizations } from '@pilo/organizations';

// Connects the catalog's and billing's admin Sales lists to the organizations domain: which organizations a search
// finds, and how each one is named.
export class OrganizationsCustomerDirectory
  implements CatalogCustomerDirectory, BillingCustomerDirectory
{
  constructor(private readonly organizations: ListOrganizations) {}

  async search(query: string, limit: number): Promise<string[]> {
    const page = await this.organizations.execute({ query, limit });
    return page.items.map((item) => item.organization.id);
  }

  async labels(organizationIds: string[]): Promise<CatalogOrganizationLabel[]> {
    return (await this.organizations.describe(organizationIds)).map((item) => {
      const { id, name, logoUrl } = item.organization.toState();
      return { id, name, ownerEmail: item.owner?.email ?? null, logoUrl };
    });
  }
}
