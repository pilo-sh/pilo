import type { InvitationViews } from './invitation-views.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  Clock,
  InvitationRepository,
  InvitationView,
  SessionInput,
} from './organizations.types.js';

// Invitations waiting for the signed-in person (sent to their email address, not expired).
export class ListMyInvitations {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly invitations: InvitationRepository,
    private readonly views: InvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: SessionInput): Promise<InvitationView[]> {
    const person = await this.access.authenticated(input.sessionToken);
    const now = this.clock();
    const pending = await this.invitations.listPendingForEmail(person.email.toLowerCase());
    return this.views.describe(
      pending.filter((invitation) => invitation.statusAt(now) === 'pending'),
      now,
    );
  }
}
