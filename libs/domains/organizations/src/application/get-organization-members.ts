import type { Role } from '../domain/role.js';
import type {
  MembershipRepository,
  OrganizationMemberGrant,
  OrganizationRepository,
  RoleRepository,
} from './organizations.types.js';

// For other domains, through apps/api bridges (e.g. who reviews a project access request):
// the members of an organization with their role; empty when it does not exist or is deleted.
export class GetOrganizationMembers {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly memberships: MembershipRepository,
    private readonly roles: RoleRepository,
  ) {}

  async execute(input: { organizationId: string }): Promise<OrganizationMemberGrant[]> {
    if ((await this.organizations.findSummary(input.organizationId)) === null) {
      return [];
    }
    const [memberships, roles] = await Promise.all([
      this.memberships.list(input.organizationId),
      this.roles.list('organization'),
    ]);
    const rolesById = new Map<string, Role>(roles.map((role) => [role.id, role]));
    return memberships.flatMap((membership) => {
      const role = rolesById.get(membership.roleId);
      return role ? [{ accountId: membership.accountId, role }] : [];
    });
  }
}
