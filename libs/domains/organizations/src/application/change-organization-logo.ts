import { OrganizationNotFoundError } from '../domain/errors.js';
import type { OrganizationAccess } from './organization-access.js';
import type { OrganizationLogos } from './organization-logos.js';
import type {
  MemberAccess,
  OrganizationInput,
  OrganizationRepository,
} from './organizations.types.js';

// A member holding organization.update uploads or removes the organization's logo, through the
// application's backend with their session (ADR-026 § 4).
export class ChangeOrganizationLogo {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly logos: OrganizationLogos,
  ) {}

  async upload(input: OrganizationInput & { bytes: Buffer }): Promise<MemberAccess> {
    const access = await this.updater(input);
    await this.logos.upload(access.organization, input.bytes);
    return access;
  }

  async remove(input: OrganizationInput): Promise<MemberAccess> {
    const access = await this.updater(input);
    await this.logos.useAddress(access.organization, null);
    return access;
  }

  private async updater(input: OrganizationInput): Promise<MemberAccess> {
    const { person: _person, ...access } = await this.access.member(
      input.sessionToken,
      input.organizationId,
      'organization.update',
    );
    return access;
  }
}

// The admin uploads or removes an organization's logo (ADR-026 § 4).
export class AdminChangeOrganizationLogo {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly logos: OrganizationLogos,
  ) {}

  async upload(input: { organizationId: string; bytes: Buffer }): Promise<void> {
    await this.logos.upload(await this.organization(input.organizationId), input.bytes);
  }

  async remove(input: { organizationId: string }): Promise<void> {
    await this.logos.useAddress(await this.organization(input.organizationId), null);
  }

  private async organization(organizationId: string) {
    const organization = await this.organizations.findById(organizationId);
    if (!organization) {
      throw new OrganizationNotFoundError();
    }
    return organization;
  }
}
