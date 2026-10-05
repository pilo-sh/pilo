import type {
  CatalogOrganizationDirectory,
  CatalogOrganizationMembership,
} from '@pilo-platform/catalog';
import type { GetOrganizationMembership } from '@pilo-platform/organizations';
import type { UsageOrganizationDirectory } from '@pilo-platform/usage';

// Connects the catalog and usage domains to the organizations domain: whether an organization
// exists, and the permissions of a person in it.
export class OrganizationsMembershipDirectory
  implements CatalogOrganizationDirectory, UsageOrganizationDirectory
{
  constructor(private readonly getMembership: GetOrganizationMembership) {}

  async membership(
    organizationId: string,
    accountId: string,
  ): Promise<CatalogOrganizationMembership | null> {
    const membership = await this.getMembership.execute({ organizationId, accountId });
    if (!membership) {
      return null;
    }
    return { permissions: membership.role ? membership.role.permissions : null };
  }
}
