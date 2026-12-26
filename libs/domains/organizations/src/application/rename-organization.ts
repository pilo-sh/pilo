import { OrganizationNotFoundError } from '../domain/errors.js';
import type { Organization } from '../domain/organization.js';
import type { OrganizationAccess } from './organization-access.js';
import type { OrganizationLogos } from './organization-logos.js';
import type {
  Clock,
  MemberAccess,
  OrganizationInput,
  OrganizationRepository,
  OrganizationUpdate,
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

  async execute(input: OrganizationInput & OrganizationUpdate): Promise<MemberAccess> {
    const { person: _person, ...access } = await this.access.member(
      input.sessionToken,
      input.organizationId,
      'organization.update',
    );
    await applyUpdate(this.organizations, this.logos, access.organization, input, this.clock());
    return access;
  }
}

// The admin renames an organization or sets its logo address (#521): the same rules, no member.
export class AdminUpdateOrganization {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly logos: OrganizationLogos,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: OrganizationUpdate & { organizationId: string }): Promise<void> {
    const organization = await this.organizations.findById(input.organizationId);
    if (!organization) {
      throw new OrganizationNotFoundError();
    }
    await applyUpdate(this.organizations, this.logos, organization, input, this.clock());
  }
}

async function applyUpdate(
  organizations: OrganizationRepository,
  logos: OrganizationLogos,
  organization: Organization,
  input: OrganizationUpdate,
  now: Date,
): Promise<void> {
  if (input.name !== undefined) {
    organization.rename(input.name, now);
  }
  if (input.logoUrl === undefined) {
    await organizations.save(organization);
  } else {
    await logos.useAddress(organization, input.logoUrl);
  }
}
