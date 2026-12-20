import type { OrganizationAccess } from './organization-access.js';
import type { OrganizationLogos } from './organization-logos.js';
import type {
  Clock,
  MemberAccess,
  OrganizationInput,
  OrganizationRepository,
} from './organizations.types.js';

// Renames the organization and sets the application's own address for its logo, or removes it
// (ADR-026 § 1): whichever is given. Needs organization.update.
export class RenameOrganization {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly organizations: OrganizationRepository,
    private readonly logos: OrganizationLogos,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(
    input: OrganizationInput & { name?: string; logoUrl?: string | null },
  ): Promise<MemberAccess> {
    const { person: _person, ...access } = await this.access.member(
      input.sessionToken,
      input.organizationId,
      'organization.update',
    );
    if (input.name !== undefined) {
      access.organization.rename(input.name, this.clock());
    }
    if (input.logoUrl === undefined) {
      await this.organizations.save(access.organization);
    } else {
      await this.logos.useAddress(access.organization, input.logoUrl);
    }
    return access;
  }
}
