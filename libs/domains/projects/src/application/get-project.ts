import type { ProjectAccess } from './project-access.js';
import type { ProjectInput, ProjectView } from './projects.types.js';

// « Is this project the person's, with which permissions, and which external reference »:
// checked on every opening of the project.
export class GetProject {
  constructor(private readonly access: ProjectAccess) {}

  async execute(input: ProjectInput): Promise<ProjectView> {
    const {
      person: _person,
      organizationRole: _role,
      ...view
    } = await this.access.project(input.sessionToken, input.projectId);
    return view;
  }
}
