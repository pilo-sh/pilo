import type { ProjectAccess } from './project-access.js';
import type { ProjectMemberViews } from './project-member-views.js';
import type { ProjectInput, ProjectMemberRepository, ProjectMemberView } from './projects.types.js';

// Everyone who sees the project sees who it is shared with.
export class ListProjectMembers {
  constructor(
    private readonly access: ProjectAccess,
    private readonly members: ProjectMemberRepository,
    private readonly views: ProjectMemberViews,
  ) {}

  async execute(input: ProjectInput): Promise<ProjectMemberView[]> {
    const { project } = await this.access.project(input.sessionToken, input.projectId);
    return this.views.describe(project.organizationId, await this.members.list(project));
  }
}
