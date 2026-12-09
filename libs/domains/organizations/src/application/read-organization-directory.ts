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

  async members(organizationId: string): Promise<MemberView[]> {
    await this.organization(organizationId);
    return describeMembers(await this.memberships.list(organizationId), this.roles, this.accounts);
  }

  // Pending invitations, expired ones included (reported as expired), like a member's list.
  async pendingInvitations(organizationId: string): Promise<InvitationView[]> {
    await this.organization(organizationId);
    return this.views.describe(await this.invitations.listPending(organizationId), this.clock());
  }
}
