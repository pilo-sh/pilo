import { fillPage, type PageSlice } from '@pilo/pagination';
import type { ProjectAccess } from './project-access.js';
import type { ProjectMemberViews } from './project-member-views.js';
import type {
  PageInput,
  ProjectInput,
  ProjectMemberRepository,
  ProjectMemberView,
} from './projects.types.js';

// Everyone who sees the project sees who it is shared with: one page, oldest first.
export class ListProjectMembers {
  constructor(
    private readonly access: ProjectAccess,
    private readonly members: ProjectMemberRepository,
    private readonly views: ProjectMemberViews,
  ) {}

  async execute(input: ProjectInput & PageInput): Promise<PageSlice<ProjectMemberView>> {
    const { project } = await this.access.project(input.sessionToken, input.projectId);
    return fillPage(input.page, {
      read: (request) => this.members.listPage(project, request),
      describe: (members) => this.views.describe(project.organizationId, members),
      rowOf: (view) => view.member,
    });
  }
}
