import { fillPage, type PageSlice } from '@pilo/pagination';
import type { InvitationViews } from './invitation-views.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  Clock,
  InvitationRepository,
  InvitationView,
  PageInput,
  SessionInput,
} from './organizations.types.js';

// One page of the invitations waiting for the signed-in person (sent to their email address, not
// expired), oldest first.
export class ListMyInvitations {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly invitations: InvitationRepository,
    private readonly views: InvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: SessionInput & PageInput): Promise<PageSlice<InvitationView>> {
    const person = await this.access.authenticated(input.sessionToken);
    // Invitations are found by address: only an address the person proved is theirs finds them
    // (#497). An account a provider created without verifying its address sees none.
    if (!person.emailVerified) {
      return { items: [], next: null };
    }
    const now = this.clock();
    const email = person.email.toLowerCase();
    return fillPage(input.page, {
      read: (request) => this.invitations.listWaitingPageForEmail(email, now, request),
      // An invitation to an organization deleted since is left out.
      describe: (invitations) => this.views.describe(invitations, now),
      rowOf: (view) => view.invitation,
    });
  }
}
