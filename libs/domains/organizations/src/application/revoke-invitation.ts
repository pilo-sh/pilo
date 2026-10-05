import { InvitationNotFoundError } from '../domain/errors.js';
import type { OrganizationAccess } from './organization-access.js';
import type { Clock, InvitationRepository, OrganizationInput } from './organizations.types.js';

export class RevokeInvitation {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly invitations: InvitationRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: OrganizationInput & { invitationId: string }): Promise<void> {
    const caller = await this.access.member(
      input.sessionToken,
      input.organizationId,
      'members.invite',
    );
    const invitation = await this.invitations.findById(input.organizationId, input.invitationId);
    if (!invitation) {
      throw new InvitationNotFoundError();
    }
    invitation.revoke(caller.person.accountId, this.clock());
    await this.invitations.save(invitation);
  }
}
