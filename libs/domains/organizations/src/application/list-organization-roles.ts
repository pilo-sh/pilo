import type { Role } from '../domain/role.js';
import type { OrganizationAccess } from './organization-access.js';
import type { OrganizationInput, RoleRepository } from './organizations.types.js';

// The roles a member can choose from in this organization (organization and project scopes).
export class ListOrganizationRoles {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly roles: RoleRepository,
  ) {}

  async execute(input: OrganizationInput): Promise<Role[]> {
    await this.access.member(input.sessionToken, input.organizationId);
    return this.roles.list();
  }
}
