import type { OrganizationAccess } from './organization-access.js';
import type { MemberAccess, OrganizationInput } from './organizations.types.js';

export class GetOrganization {
  constructor(private readonly access: OrganizationAccess) {}

  async execute(input: OrganizationInput): Promise<MemberAccess> {
    const { person: _person, ...access } = await this.access.member(
      input.sessionToken,
      input.organizationId,
    );
    return access;
  }
}
