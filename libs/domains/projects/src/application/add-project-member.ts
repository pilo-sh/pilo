import { generateId } from '@pilo-platform/ids';
import { AlreadyProjectMemberError, NotOrganizationMemberError } from '../domain/errors.js';
import { ProjectMember } from '../domain/project-member.js';
import { PROJECT_MEMBER_ID_PREFIX, PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type { ProjectMemberViews } from './project-member-views.js';
import { projectRole } from './project-role.js';
import type {
  Clock,
  OrganizationDirectory,
  ProjectInput,
  ProjectMemberRepository,
  ProjectMemberView,
} from './projects.types.js';

// Shares a project with a member of its organization (project.share). People outside the
// organization will be invited by email.
export class AddProjectMember {
  constructor(
    private readonly access: ProjectAccess,
    private readonly members: ProjectMemberRepository,
    private readonly organizations: OrganizationDirectory,
    private readonly views: ProjectMemberViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(
    input: ProjectInput & { accountId: string; roleId: string },
  ): Promise<ProjectMemberView> {
    const { project } = await this.access.project(
      input.sessionToken,
      input.projectId,
      PROJECT_PERMISSIONS.share,
    );
    const role = await projectRole(this.organizations, input.roleId);
    const organization = await this.organizations.membership(
      project.organizationId,
      input.accountId,
    );
    if (!organization?.role) {
      throw new NotOrganizationMemberError();
    }
    const member = ProjectMember.create({
      id: generateId(PROJECT_MEMBER_ID_PREFIX),
      projectId: project.id,
      organizationId: project.organizationId,
      accountId: input.accountId,
      roleId: role.id,
      now: this.clock(),
    });
    if (!(await this.members.insert(project, member))) {
      throw new AlreadyProjectMemberError();
    }
    return this.views.describeOne(project.organizationId, member);
  }
}
