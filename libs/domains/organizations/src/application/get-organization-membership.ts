import type { OrganizationMembershipView, OrganizationRepository } from './organizations.types.js';

// For other domains, through apps/api bridges (e.g. projects): the organization's name and
// the account's role in it. null when the organization does not exist or is deleted.
export class GetOrganizationMembership {
  constructor(private readonly organizations: OrganizationRepository) {}

  async execute(input: {
    organizationId: string;
    accountId: string;
  }): Promise<OrganizationMembershipView | null> {
    const access = await this.organizations.findAccess(input.organizationId, input.accountId);
    if (access) {
      return { organizationName: access.organization.toState().name, role: access.role };
    }
    const organizationName = await this.organizations.findName(input.organizationId);
    return organizationName === null ? null : { organizationName, role: null };
  }
}
