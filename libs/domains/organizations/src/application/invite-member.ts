import { generateId } from '@pilo-platform/ids';
import type { RateLimiter } from '@pilo-platform/rate-limit';
import { AlreadyMemberError } from '../domain/errors.js';
import { Invitation, normalizeInvitationEmail } from '../domain/invitation.js';
import { INVITATION_ID_PREFIX, INVITATION_TTL_DAYS } from '../domain/organizations.constants.js';
import { assignableRole } from './assignable-role.js';
import type { InvitationViews } from './invitation-views.js';
import type { OrganizationAccess } from './organization-access.js';
import { ORGANIZATIONS_RATE_LIMITS } from './organizations.constants.js';
import type {
  AccountDirectory,
  Clock,
  InvitationRepository,
  InvitationView,
  InviteMemberInput,
  MembershipRepository,
  OrganizationNotifier,
  OrganizationSettingsRepository,
  RoleRepository,
  TokenGenerator,
} from './organizations.types.js';

// Invites an email with a role (members.invite). Inviting an email with a pending invitation
// sends a new link with the new role.
export class InviteMember {
  constructor(
    private readonly deps: {
      access: OrganizationAccess;
      invitations: InvitationRepository;
      memberships: MembershipRepository;
      roles: RoleRepository;
      settings: OrganizationSettingsRepository;
      accounts: AccountDirectory;
      tokens: TokenGenerator;
      notifier: OrganizationNotifier;
      rateLimiter: RateLimiter;
      views: InvitationViews;
      clock?: Clock;
    },
  ) {}

  async execute(input: InviteMemberInput): Promise<InvitationView> {
    const { access, invitations, memberships, roles, settings, accounts, tokens } = this.deps;
    const caller = await access.member(input.sessionToken, input.organizationId, 'members.invite');
    caller.organization.assertTeam();
    const role = await assignableRole(roles, input.roleId, caller.role);
    const email = normalizeInvitationEmail(input.email);
    const instance = await settings.get();
    instance.assertInvitationsConfigured();
    await this.deps.rateLimiter.consume(
      ORGANIZATIONS_RATE_LIMITS.invitationsPerOrganization,
      input.organizationId,
    );
    const account = await accounts.findByEmail(email);
    if (account && (await memberships.isMember(input.organizationId, account.accountId))) {
      throw new AlreadyMemberError();
    }

    const now = this.deps.clock?.() ?? new Date();
    const token = tokens.generate();
    const reissue = {
      roleId: role.id,
      tokenHash: token.hash,
      invitedBy: caller.person.accountId,
      now,
    };
    let invitation = await invitations.findPendingByEmail(input.organizationId, email);
    if (invitation) {
      invitation.reissue(reissue);
      await invitations.save(invitation);
    } else {
      invitation = Invitation.issue({
        id: generateId(INVITATION_ID_PREFIX),
        organizationId: input.organizationId,
        email,
        ...reissue,
      });
      if ((await invitations.insert(invitation)) === 'pending_exists') {
        // A concurrent invitation of the same email won: reissue it instead.
        invitation = await invitations.findPendingByEmail(input.organizationId, email);
        if (!invitation) {
          throw new Error('Pending invitation disappeared');
        }
        invitation.reissue(reissue);
        await invitations.save(invitation);
      }
    }

    await this.deps.notifier.sendInvitation({
      to: email,
      // A team: always named.
      organizationName: caller.organization.toState().name ?? '',
      inviterName: caller.person.firstName,
      roleName: role.toState().name,
      invitationUrl: instance.invitationUrl(token.token),
      expiresInDays: INVITATION_TTL_DAYS,
    });
    return this.deps.views.describeOne(invitation, now);
  }
}
