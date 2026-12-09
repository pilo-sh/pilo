import { generateId } from '@pilo/ids';
import {
  AccessPendingError,
  EmailNotVerifiedError,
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
  InvitationIdInput,
  InvitationRepository,
  InvitationTokenInput,
  MemberAccess,
  OrganizationRepository,
  OrganizationSettingsRepository,
  TokenGenerator,
} from './organizations.types.js';

// The signed-in person answers, with its link, an invitation sent to their email address.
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
abstract class InvitationAcceptance {
  constructor(
    protected readonly access: OrganizationAccess,
    protected readonly invitations: InvitationRepository,
    private readonly organizations: OrganizationRepository,
    private readonly settings: OrganizationSettingsRepository,
    private readonly accessGranter: AccessGranter,
    protected readonly clock: Clock = () => new Date(),
  ) {}

  // The membership, the activity entry and the `member.joined` event are written with the accepted
  // invitation (InvitationRepository.accept).
  protected async join(person: Person, invitation: Invitation): Promise<MemberAccess> {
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

// With the token of the emailed link: holding it proves the person read that email.
export class AcceptInvitation extends InvitationAcceptance {
  constructor(
    access: OrganizationAccess,
    invitations: InvitationRepository,
    private readonly tokens: TokenGenerator,
    organizations: OrganizationRepository,
    settings: OrganizationSettingsRepository,
    accessGranter: AccessGranter,
    clock?: Clock,
  ) {
    super(access, invitations, organizations, settings, accessGranter, clock);
  }

  async execute(input: InvitationTokenInput): Promise<MemberAccess> {
    const person = await this.access.authenticated(input.sessionToken);
    const invitation = await this.invitations.findByTokenHash(this.tokens.hash(input.token));
    if (!invitation) {
      throw new InvitationNotFoundError();
    }
    if (invitation.email !== person.email.toLowerCase()) {
      throw new InvitationEmailMismatchError();
    }
    return this.join(person, invitation);
  }
}

// With the invitation's id (#390), as the person's own list gives it: for an "accept" button or a
// command line, without the link. An id is no secret, so the proof is the person's verified email
// address, equal to the invitation's. An invitation sent to someone else is not found, like an
// unknown id: its existence is not disclosed.
export class AcceptInvitationById extends InvitationAcceptance {
  async execute(input: InvitationIdInput): Promise<MemberAccess> {
    const person = await this.access.authenticated(input.sessionToken);
    // Before anything is read of the invitation: the answer says nothing about it.
    if (!person.emailVerified) {
      throw new EmailNotVerifiedError();
    }
    const invitation = await this.invitations.findByIdForEmail(
      input.invitationId,
      person.email.toLowerCase(),
    );
    if (!invitation) {
      throw new InvitationNotFoundError();
    }
    return this.join(person, invitation);
  }
}

export class DeclineInvitation extends InvitationResponse {
  async execute(input: InvitationTokenInput): Promise<void> {
    const { person, invitation } = await this.invitationFor(input);
    invitation.decline(person.accountId, this.clock());
    await this.invitations.save(invitation);
  }
}
