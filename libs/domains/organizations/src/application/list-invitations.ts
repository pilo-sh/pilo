import type { InvitationViews } from './invitation-views.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  Clock,
  InvitationRepository,
  InvitationView,
  OrganizationInput,
} from './organizations.types.js';

// Pending invitations of an organization (expired ones included, reported as expired).
export class ListInvitations {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly invitations: InvitationRepository,
    private readonly views: InvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: OrganizationInput): Promise<InvitationView[]> {
    await this.access.member(input.sessionToken, input.organizationId, 'members.invite');
    return this.views.describe(
      await this.invitations.listPending(input.organizationId),
      this.clock(),
    );
  }
}
