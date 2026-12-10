import { fillPage, type PageSlice } from '@pilo/pagination';
import { PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type { ProjectInvitationViews } from './project-invitation-views.js';
import type {
  Clock,
  PageInput,
  ProjectInput,
  ProjectInvitationRepository,
  ProjectInvitationView,
} from './projects.types.js';

// One page of the pending invitations of a project (expired ones included, reported as expired),
// oldest first.
export class ListProjectInvitations {
  constructor(
    private readonly access: ProjectAccess,
    private readonly invitations: ProjectInvitationRepository,
    private readonly views: ProjectInvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ProjectInput & PageInput): Promise<PageSlice<ProjectInvitationView>> {
    await this.access.project(input.sessionToken, input.projectId, PROJECT_PERMISSIONS.share);
    const now = this.clock();
    return fillPage(input.page, {
      read: (request) => this.invitations.listPendingPage(input.projectId, request),
      describe: (invitations) => this.views.describe(invitations, now),
      rowOf: (view) => view.invitation,
    });
  }
}
