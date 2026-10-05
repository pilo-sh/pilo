import { ProjectMemberNotFoundError } from '../domain/errors.js';
import { PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type { ProjectMemberViews } from './project-member-views.js';
import { projectRole } from './project-role.js';
import type {
  Clock,
  OrganizationDirectory,
  ProjectMemberInput,
  ProjectMemberRepository,
  ProjectMemberView,
} from './projects.types.js';

export class ChangeProjectMemberRole {
  constructor(
    private readonly access: ProjectAccess,
    private readonly members: ProjectMemberRepository,
    private readonly organizations: OrganizationDirectory,
    private readonly views: ProjectMemberViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ProjectMemberInput & { roleId: string }): Promise<ProjectMemberView> {
    const { project } = await this.access.project(
      input.sessionToken,
      input.projectId,
      PROJECT_PERMISSIONS.share,
    );
    const role = await projectRole(this.organizations, input.roleId);
    const member = await this.members.findById(project, input.memberId);
    if (!member) {
      throw new ProjectMemberNotFoundError();
    }
    member.changeRole(role.id, this.clock());
    await this.members.save(project, member);
    return this.views.describeOne(project.organizationId, member);
  }
}
