import { PermissionDeniedError } from '../domain/errors.js';
import { PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type {
  Clock,
  ProjectRepository,
  ProjectView,
  UpdateProjectInput,
} from './projects.types.js';

// project.edit for the name, reference and metadata; project.share for the visibility.
export class UpdateProject {
  constructor(
    private readonly access: ProjectAccess,
    private readonly projects: ProjectRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UpdateProjectInput): Promise<ProjectView> {
    const { visibility, ...content } = input.changes;
    const {
      person: _person,
      organizationRole: _role,
      ...view
    } = await this.access.project(input.sessionToken, input.projectId);
    if (Object.keys(content).length > 0 && !view.permissions.includes(PROJECT_PERMISSIONS.edit)) {
      throw new PermissionDeniedError(PROJECT_PERMISSIONS.edit);
    }
    if (visibility !== undefined && !view.permissions.includes(PROJECT_PERMISSIONS.share)) {
      throw new PermissionDeniedError(PROJECT_PERMISSIONS.share);
    }
    view.project.change(input.changes, this.clock());
    await this.projects.save(view.project);
    return view;
  }
}
