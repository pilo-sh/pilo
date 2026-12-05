import type { ProjectMemberRepository, RoleMemberCount } from './projects.types.js';

// Admin: how many project members hold each project role, across organizations (#219). Roles are
// organizations' instance data; their members per project live here.
export class CountProjectMembersByRole {
  constructor(private readonly members: ProjectMemberRepository) {}

  execute(): Promise<RoleMemberCount[]> {
    return this.members.countByRole();
  }
}
