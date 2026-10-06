import {
  BUILT_IN_ROLE_IDS,
  type GetOrganizationMembers,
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
    private readonly getMembers: GetOrganizationMembers,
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
      personal: membership.personal,
      role: membership.role ? toGrant(membership.role) : null,
    };
  }

  async members(organizationId: string): Promise<{ accountId: string; role: RoleGrant }[]> {
    const members = await this.getMembers.execute({ organizationId });
    return members.map((member) => ({ accountId: member.accountId, role: toGrant(member.role) }));
  }

  async projectRoles(): Promise<RoleGrant[]> {
    return (await this.listRoles.execute({ scope: 'project' })).map(toGrant);
  }

  // The built-in editor role: it cannot be deleted.
  creatorRoleId(): string {
    return BUILT_IN_ROLE_IDS.editor;
  }
}
