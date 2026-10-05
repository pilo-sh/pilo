import type { ProjectAccess } from './project-access.js';
import type { ProjectInput, ProjectPinRepository } from './projects.types.js';

export class UnpinProject {
  constructor(
    private readonly access: ProjectAccess,
    private readonly pins: ProjectPinRepository,
  ) {}

  async execute(input: ProjectInput): Promise<void> {
    const { person, project } = await this.access.project(input.sessionToken, input.projectId);
    await this.pins.unpin(person.accountId, project.id);
  }
}
