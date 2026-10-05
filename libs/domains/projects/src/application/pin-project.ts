import type { ProjectAccess } from './project-access.js';
import type { Clock, ProjectInput, ProjectPinRepository } from './projects.types.js';

// Pins are personal: any person who sees the project can pin it.
export class PinProject {
  constructor(
    private readonly access: ProjectAccess,
    private readonly pins: ProjectPinRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ProjectInput): Promise<void> {
    const { person, project } = await this.access.project(input.sessionToken, input.projectId);
    await this.pins.pin(person.accountId, project.id, this.clock());
  }
}
