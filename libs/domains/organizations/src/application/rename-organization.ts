import type { OrganizationAccess } from './organization-access.js';
import type {
  Clock,
  MemberAccess,
  OrganizationInput,
  OrganizationRepository,
} from './organizations.types.js';

export class RenameOrganization {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly organizations: OrganizationRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: OrganizationInput & { name: string }): Promise<MemberAccess> {
    const { person: _person, ...access } = await this.access.member(
      input.sessionToken,
      input.organizationId,
      'organization.update',
    );
    access.organization.rename(input.name, this.clock());
    await this.organizations.save(access.organization);
    return access;
  }
}
