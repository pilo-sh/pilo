import {
  BUILT_IN_ROLE_IDS,
  type GetOrganizationMembership,
  type ListRoles,
  type Role,
} from '@pilo-platform/organizations';
import type {
  OrganizationDirectory,
  OrganizationMembership,
  RoleGrant,
} from '@pilo-platform/projects';

function toGrant(role: Role): RoleGrant {
  return { id: role.id, name: role.toState().name, permissions: role.permissions };
}

// Connects the projects domain to the organizations domain: memberships and project roles.
export class OrganizationsDirectory implements OrganizationDirectory {
  constructor(
    private readonly getMembership: GetOrganizationMembership,
    private readonly listRoles: ListRoles,
  ) {}

  async membership(
    organizationId: string,
    accountId: string,
  ): Promise<OrganizationMembership | null> {
    const membership = await this.getMembership.execute({ organizationId, accountId });
    if (!membership) {
      return null;
    }
    return {
      organizationName: membership.organizationName,
      role: membership.role ? toGrant(membership.role) : null,
    };
  }

  async projectRoles(): Promise<RoleGrant[]> {
    return (await this.listRoles.execute({ scope: 'project' })).map(toGrant);
  }

  // The built-in editor role: it cannot be deleted.
  creatorRoleId(): string {
    return BUILT_IN_ROLE_IDS.editor;
  }
}
