import { PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type { ProjectInvitationViews } from './project-invitation-views.js';
import type {
  Clock,
  ProjectInput,
  ProjectInvitationRepository,
  ProjectInvitationView,
} from './projects.types.js';

// Pending invitations of a project (expired ones included, reported as expired).
export class ListProjectInvitations {
  constructor(
    private readonly access: ProjectAccess,
    private readonly invitations: ProjectInvitationRepository,
    private readonly views: ProjectInvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ProjectInput): Promise<ProjectInvitationView[]> {
    await this.access.project(input.sessionToken, input.projectId, PROJECT_PERMISSIONS.share);
    return this.views.describe(await this.invitations.listPending(input.projectId), this.clock());
  }
}
