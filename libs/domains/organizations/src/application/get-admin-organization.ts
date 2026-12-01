import { OrganizationNotFoundError } from '../domain/errors.js';
import type { ListOrganizations } from './list-organizations.js';
import type {
  AdminOrganizationDetail,
  CommerceDirectory,
  MembershipRepository,
  RoleRepository,
} from './organizations.types.js';

// One organization for the admin's customer detail (#215): the list item, its members by role
// and the revenue collected since the start.
export class GetAdminOrganization {
  constructor(
    private readonly organizations: ListOrganizations,
    private readonly memberships: MembershipRepository,
    private readonly roles: RoleRepository,
    private readonly commerce: CommerceDirectory,
  ) {}

  async execute(organizationId: string): Promise<AdminOrganizationDetail> {
    const [item] = (await this.organizations.execute({ query: organizationId, limit: 1 })).items;
    if (!item || item.organization.id !== organizationId) {
      throw new OrganizationNotFoundError();
    }
    const [members, roles, revenue] = await Promise.all([
      this.memberships.list(organizationId),
      this.roles.list(),
      this.commerce.revenueOf(organizationId),
    ]);
    const counts = new Map<string, number>();
    for (const member of members) {
      const { roleId } = member.toState();
      counts.set(roleId, (counts.get(roleId) ?? 0) + 1);
    }
    // In the roles' order: built-in roles first.
    return Object.assign(item, {
      membersByRole: roles.flatMap((role) => {
        const count = counts.get(role.id);
        return count ? [{ roleId: role.id, name: role.toState().name, count }] : [];
      }),
      revenue,
    });
  }
}
