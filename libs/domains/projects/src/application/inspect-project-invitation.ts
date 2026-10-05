import { InvitationNotFoundError } from '../domain/errors.js';
import type { ProjectInvitationViews } from './project-invitation-views.js';
import type {
  Clock,
  ProjectInvitationRepository,
  ProjectInvitationView,
  TokenGenerator,
} from './projects.types.js';

// What a project invitation link is about, before signing in: also for used, revoked or
// expired ones.
export class InspectProjectInvitation {
  constructor(
    private readonly invitations: ProjectInvitationRepository,
    private readonly tokens: TokenGenerator,
    private readonly views: ProjectInvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { token: string }): Promise<ProjectInvitationView> {
    const invitation = await this.invitations.findByTokenHash(this.tokens.hash(input.token));
    if (!invitation) {
      throw new InvitationNotFoundError();
    }
    return this.views.describeOne(invitation, this.clock());
  }
}
