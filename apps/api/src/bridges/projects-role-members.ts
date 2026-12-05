import type { ProjectRoleMembers, RoleMemberCount } from '@pilo/organizations';
import type { CountProjectMembersByRole } from '@pilo/projects';

// Connects the organizations domain to the projects domain: project roles are organizations'
// instance data, their members live in projects (the admin's role list, #219).
export class ProjectsRoleMembers implements ProjectRoleMembers {
  constructor(private readonly countMembers: CountProjectMembersByRole) {}

  countByRole(): Promise<RoleMemberCount[]> {
    return this.countMembers.execute();
  }
}
