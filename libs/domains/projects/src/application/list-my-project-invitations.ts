import { fillPage, type PageSlice } from '@pilo/pagination';
import type { ProjectAccess } from './project-access.js';
import type { ProjectInvitationViews } from './project-invitation-views.js';
import type {
  Clock,
  PageInput,
  ProjectInvitationRepository,
  ProjectInvitationView,
  SessionInput,
} from './projects.types.js';

// One page of the project invitations waiting for the signed-in person (sent to their email, not
// expired), oldest first.
export class ListMyProjectInvitations {
  constructor(
    private readonly access: ProjectAccess,
    private readonly invitations: ProjectInvitationRepository,
    private readonly views: ProjectInvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: SessionInput & PageInput): Promise<PageSlice<ProjectInvitationView>> {
    const person = await this.access.authenticated(input.sessionToken);
    const now = this.clock();
    const email = person.email.toLowerCase();
    return fillPage(input.page, {
      read: (request) => this.invitations.listWaitingPageForEmail(email, now, request),
      // An invitation to a project or an organization deleted since is left out.
      describe: (invitations) => this.views.describe(invitations, now),
      rowOf: (view) => view.invitation,
    });
  }
}
