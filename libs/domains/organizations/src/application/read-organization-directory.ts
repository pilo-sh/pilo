import { fillPage, type PageRequest, type PageSlice } from '@pilo/pagination';
import { OrganizationNotFoundError } from '../domain/errors.js';
import type { Organization } from '../domain/organization.js';
import type { InvitationViews } from './invitation-views.js';
import { describeMembers } from './member-views.js';
import type {
  AccountDirectory,
  Clock,
  InvitationRepository,
  InvitationView,
  MembershipRepository,
  MemberView,
  OrganizationRepository,
  RoleRepository,
} from './organizations.types.js';

// What an application's backend reads of an organization without a person's session
// (`organizations.read`, ADR-013 § 8): the organization, its members with their roles, its pending
// invitations. Read only. The key names the application: an organization of another one, a deleted
// one and an unknown one are not found, alike.
export class ReadOrganizationDirectory {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly memberships: MembershipRepository,
    private readonly invitations: InvitationRepository,
    private readonly roles: RoleRepository,
    private readonly accounts: AccountDirectory,
    private readonly views: InvitationViews,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async organization(organizationId: string): Promise<Organization> {
    const organization = await this.organizations.findById(organizationId);
    if (!organization) {
      throw new OrganizationNotFoundError();
    }
    return organization;
  }

  // One page, oldest first, like a member's list.
  async members(organizationId: string, page: PageRequest): Promise<PageSlice<MemberView>> {
    await this.organization(organizationId);
    return fillPage(page, {
      read: (request) => this.memberships.listPage(organizationId, request),
      describe: (memberships) => describeMembers(memberships, this.roles, this.accounts),
      rowOf: (view) => view.membership,
    });
  }

  // One page of the pending invitations, expired ones included (reported as expired), like a
  // member's list.
  async pendingInvitations(
    organizationId: string,
    page: PageRequest,
  ): Promise<PageSlice<InvitationView>> {
    await this.organization(organizationId);
    const now = this.clock();
    return fillPage(page, {
      read: (request) => this.invitations.listPendingPage(organizationId, request),
      describe: (invitations) => this.views.describe(invitations, now),
      rowOf: (view) => view.invitation,
    });
  }
}
