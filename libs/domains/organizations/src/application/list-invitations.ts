import { fillPage, type PageSlice } from '@pilo/pagination';
import type { InvitationViews } from './invitation-views.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  Clock,
  InvitationRepository,
  InvitationView,
  OrganizationInput,
  PageInput,
} from './organizations.types.js';

// One page of the pending invitations of an organization (expired ones included, reported as
// expired), oldest first.
export class ListInvitations {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly invitations: InvitationRepository,
    private readonly views: InvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: OrganizationInput & PageInput): Promise<PageSlice<InvitationView>> {
    await this.access.member(input.sessionToken, input.organizationId, 'members.invite');
    const now = this.clock();
    return fillPage(input.page, {
      read: (request) => this.invitations.listPendingPage(input.organizationId, request),
      describe: (invitations) => this.views.describe(invitations, now),
      rowOf: (view) => view.invitation,
    });
  }
}
