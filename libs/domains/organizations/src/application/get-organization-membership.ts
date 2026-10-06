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
      return {
        organizationName: access.organization.toState().name,
        personal: access.organization.isPersonal,
        role: access.role,
      };
    }
    const summary = await this.organizations.findSummary(input.organizationId);
    return summary === null
      ? null
      : { organizationName: summary.name, personal: summary.kind === 'PERSONAL', role: null };
  }
}
