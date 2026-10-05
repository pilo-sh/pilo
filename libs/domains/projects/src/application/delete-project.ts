import { PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type { Clock, ProjectInput, ProjectRepository } from './projects.types.js';

// Logical deletion: hidden everywhere, kept in the database (no restore for now).
export class DeleteProject {
  constructor(
    private readonly access: ProjectAccess,
    private readonly projects: ProjectRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ProjectInput): Promise<void> {
    const { project, person } = await this.access.project(
      input.sessionToken,
      input.projectId,
      PROJECT_PERMISSIONS.delete,
    );
    project.delete(person.accountId, this.clock());
    await this.projects.save(project);
  }
}
