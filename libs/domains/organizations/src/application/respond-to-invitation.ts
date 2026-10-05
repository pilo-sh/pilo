import { generateId } from '@pilo-platform/ids';
import {
  AccessPendingError,
  InvitationEmailMismatchError,
  InvitationNotFoundError,
} from '../domain/errors.js';
import type { Invitation } from '../domain/invitation.js';
import { Membership } from '../domain/membership.js';
import { MEMBERSHIP_ID_PREFIX } from '../domain/organizations.constants.js';
import type { Person } from '../domain/organizations.types.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  AccessGranter,
  Clock,
  InvitationRepository,
  InvitationTokenInput,
  MemberAccess,
  OrganizationRepository,
  OrganizationSettingsRepository,
  TokenGenerator,
} from './organizations.types.js';

// The signed-in person answers an invitation sent to their email address.
abstract class InvitationResponse {
  constructor(
    protected readonly access: OrganizationAccess,
    protected readonly invitations: InvitationRepository,
    protected readonly tokens: TokenGenerator,
    protected readonly clock: Clock = () => new Date(),
  ) {}

  protected async invitationFor(
    input: InvitationTokenInput,
  ): Promise<{ person: Person; invitation: Invitation }> {
    const person = await this.access.authenticated(input.sessionToken);
    const invitation = await this.invitations.findByTokenHash(this.tokens.hash(input.token));
    if (!invitation) {
      throw new InvitationNotFoundError();
    }
    if (invitation.email !== person.email.toLowerCase()) {
      throw new InvitationEmailMismatchError();
    }
    return { person, invitation };
  }
}

// Accepting attaches the account to the organization. A person still on the waitlist gets
// access when the instance lets invitations grant it.
export class AcceptInvitation extends InvitationResponse {
  constructor(
    access: OrganizationAccess,
    invitations: InvitationRepository,
    tokens: TokenGenerator,
    private readonly organizations: OrganizationRepository,
    private readonly settings: OrganizationSettingsRepository,
    private readonly accessGranter: AccessGranter,
    clock?: Clock,
  ) {
    super(access, invitations, tokens, clock);
  }

  async execute(input: InvitationTokenInput): Promise<MemberAccess> {
    const { person, invitation } = await this.invitationFor(input);
    const grantsAccess = !person.hasAccess && (await this.settings.get()).invitationsGrantAccess;
    if (!person.hasAccess && !grantsAccess) {
      throw new AccessPendingError();
    }
    const now = this.clock();
    invitation.accept(person.accountId, now);
    const membership = Membership.create({
      id: generateId(MEMBERSHIP_ID_PREFIX),
      organizationId: invitation.organizationId,
      accountId: person.accountId,
      roleId: invitation.roleId,
      now,
    });
    await this.invitations.accept(invitation, membership);
    if (grantsAccess) {
      await this.accessGranter.grantAccess(person.accountId);
    }
    const access = await this.organizations.findAccess(invitation.organizationId, person.accountId);
    if (!access) {
      throw new InvitationNotFoundError();
    }
    return access;
  }
}

export class DeclineInvitation extends InvitationResponse {
  async execute(input: InvitationTokenInput): Promise<void> {
    const { person, invitation } = await this.invitationFor(input);
    invitation.decline(person.accountId, this.clock());
    await this.invitations.save(invitation);
  }
}
