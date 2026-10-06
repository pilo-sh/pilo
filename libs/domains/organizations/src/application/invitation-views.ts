import { InvitationNotFoundError } from '../domain/errors.js';
import type { Invitation } from '../domain/invitation.js';
import type {
  AccountDirectory,
  InvitationView,
  OrganizationRepository,
  RoleRepository,
} from './organizations.types.js';

// Describes invitations with their role, organization name and inviter.
export class InvitationViews {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly roles: RoleRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async describe(invitations: Invitation[], now: Date): Promise<InvitationView[]> {
    const [roles, inviters, names] = await Promise.all([
      this.roles.list('organization'),
      this.accounts.profiles(invitations.map((invitation) => invitation.invitedBy)),
      Promise.all(
        [...new Set(invitations.map((invitation) => invitation.organizationId))].map(
          async (id) => [id, (await this.organizations.findSummary(id))?.name ?? null] as const,
        ),
      ),
    ]);
    const namesById = new Map(names);
    return invitations.flatMap((invitation) => {
      const role = roles.find((candidate) => candidate.id === invitation.roleId);
      const organizationName = namesById.get(invitation.organizationId);
      if (!role || !organizationName) {
        return [];
      }
      const inviter = inviters.find((profile) => profile.accountId === invitation.invitedBy);
      return [
        {
          invitation,
          status: invitation.statusAt(now),
          role,
          organizationName,
          inviterName: inviter?.firstName ?? null,
        },
      ];
    });
  }

  async describeOne(invitation: Invitation, now: Date): Promise<InvitationView> {
    const [view] = await this.describe([invitation], now);
    if (!view) {
      throw new InvitationNotFoundError();
    }
    return view;
  }
}
