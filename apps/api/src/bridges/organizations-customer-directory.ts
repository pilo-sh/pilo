import type { CatalogCustomerDirectory, CatalogOrganizationLabel } from '@pilo-platform/catalog';
import type { ListOrganizations } from '@pilo-platform/organizations';

// Connects the catalog's admin lists to the organizations domain: which organizations a search
// finds, and how each one is named.
export class OrganizationsCustomerDirectory implements CatalogCustomerDirectory {
  constructor(private readonly organizations: ListOrganizations) {}

  async search(query: string, limit: number): Promise<string[]> {
    const page = await this.organizations.execute({ query, limit });
    return page.items.map((item) => item.organization.id);
  }

  async labels(organizationIds: string[]): Promise<CatalogOrganizationLabel[]> {
    return (await this.organizations.describe(organizationIds)).map((item) => {
      const { id, name } = item.organization.toState();
      return { id, name, ownerEmail: item.owner?.email ?? null };
    });
  }
}
