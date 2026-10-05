import type { ProjectAccess } from './project-access.js';
import type { ProjectInvitationViews } from './project-invitation-views.js';
import type {
  Clock,
  ProjectInvitationRepository,
  ProjectInvitationView,
  SessionInput,
} from './projects.types.js';

// Project invitations waiting for the signed-in person (sent to their email, not expired).
export class ListMyProjectInvitations {
  constructor(
    private readonly access: ProjectAccess,
    private readonly invitations: ProjectInvitationRepository,
    private readonly views: ProjectInvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: SessionInput): Promise<ProjectInvitationView[]> {
    const person = await this.access.authenticated(input.sessionToken);
    const now = this.clock();
    const pending = await this.invitations.listPendingForEmail(person.email.toLowerCase());
    return this.views.describe(
      pending.filter((invitation) => invitation.statusAt(now) === 'pending'),
      now,
    );
  }
}
