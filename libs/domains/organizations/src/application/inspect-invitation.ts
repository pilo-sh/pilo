import { InvitationNotFoundError } from '../domain/errors.js';
import type { InvitationViews } from './invitation-views.js';
import type {
  Clock,
  InvitationRepository,
  InvitationView,
  TokenGenerator,
} from './organizations.types.js';

// What an invitation link is about, before signing in: also for used, revoked or expired ones.
export class InspectInvitation {
  constructor(
    private readonly invitations: InvitationRepository,
    private readonly tokens: TokenGenerator,
    private readonly views: InvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { token: string }): Promise<InvitationView> {
    const invitation = await this.invitations.findByTokenHash(this.tokens.hash(input.token));
    if (!invitation) {
      throw new InvitationNotFoundError();
    }
    return this.views.describeOne(invitation, this.clock());
  }
}
