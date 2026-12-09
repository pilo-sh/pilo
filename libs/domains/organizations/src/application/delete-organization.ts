import type { OrganizationAccess } from './organization-access.js';
import type { Clock, OrganizationInput, OrganizationRepository } from './organizations.types.js';

// Logical deletion: the organization disappears for every member, its data is kept.
export class DeleteOrganization {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly organizations: OrganizationRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: OrganizationInput): Promise<void> {
    const { organization, person } = await this.access.member(
      input.sessionToken,
      input.organizationId,
      'organization.delete',
    );
    organization.delete(person.accountId, this.clock());
    await this.organizations.delete(organization);
  }
}
