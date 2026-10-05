import { InvitationNotFoundError } from '../domain/errors.js';
import { PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type { Clock, ProjectInput, ProjectInvitationRepository } from './projects.types.js';

export class RevokeProjectInvitation {
  constructor(
    private readonly access: ProjectAccess,
    private readonly invitations: ProjectInvitationRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ProjectInput & { invitationId: string }): Promise<void> {
    const { person } = await this.access.project(
      input.sessionToken,
      input.projectId,
      PROJECT_PERMISSIONS.share,
    );
    const invitation = await this.invitations.findById(input.projectId, input.invitationId);
    if (!invitation) {
      throw new InvitationNotFoundError();
    }
    invitation.revoke(person.accountId, this.clock());
    await this.invitations.save(invitation);
  }
}
