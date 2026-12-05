import type { RoleScope } from '../domain/organizations.types.js';
import type {
  ProjectRoleMembers,
  RoleMemberCount,
  RoleRepository,
  RoleView,
} from './organizations.types.js';

// Admin: the roles of the instance with how many members hold each (#219): organization members
// for an organization role, project members (projects domain) for a project role.
export class ListAdminRoles {
  constructor(
    private readonly roles: RoleRepository,
    private readonly projectMembers: ProjectRoleMembers,
  ) {}

  async execute(input: { scope?: RoleScope } = {}): Promise<RoleView[]> {
    const [roles, organizationCounts, projectCounts] = await Promise.all([
      this.roles.list(input.scope),
      input.scope === 'project' ? [] : this.roles.memberCounts(),
      input.scope === 'organization' ? [] : this.projectMembers.countByRole(),
    ]);
    const organization = countsById(organizationCounts);
    const project = countsById(projectCounts);
    return roles.map((role) => ({
      role,
      memberCount: (role.toState().scope === 'project' ? project : organization).get(role.id) ?? 0,
    }));
  }
}

function countsById(counts: RoleMemberCount[]): Map<string, number> {
  return new Map(counts.map((count) => [count.roleId, count.members]));
}
