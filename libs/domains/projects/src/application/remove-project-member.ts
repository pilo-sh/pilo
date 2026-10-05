import { PermissionDeniedError, ProjectMemberNotFoundError } from '../domain/errors.js';
import { PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type { ProjectMemberInput, ProjectMemberRepository } from './projects.types.js';

// Removes someone from a project (project.share), or leaves it (own membership).
export class RemoveProjectMember {
  constructor(
    private readonly access: ProjectAccess,
    private readonly members: ProjectMemberRepository,
  ) {}

  async execute(input: ProjectMemberInput): Promise<void> {
    const { project, person, permissions } = await this.access.project(
      input.sessionToken,
      input.projectId,
    );
    const member = await this.members.findById(project, input.memberId);
    if (!member) {
      throw new ProjectMemberNotFoundError();
    }
    if (member.accountId !== person.accountId && !permissions.includes(PROJECT_PERMISSIONS.share)) {
      throw new PermissionDeniedError(PROJECT_PERMISSIONS.share);
    }
    await this.members.delete(project, member.id);
  }
}
