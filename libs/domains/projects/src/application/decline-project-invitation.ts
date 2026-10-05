import type { ProjectAccess } from './project-access.js';
import { invitationForPerson } from './project-invitation-response.js';
import type {
  Clock,
  InvitationTokenInput,
  ProjectInvitationRepository,
  TokenGenerator,
} from './projects.types.js';

export class DeclineProjectInvitation {
  constructor(
    readonly access: ProjectAccess,
    readonly invitations: ProjectInvitationRepository,
    readonly tokens: TokenGenerator,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: InvitationTokenInput): Promise<void> {
    const { person, invitation } = await invitationForPerson(this, input);
    invitation.decline(person.accountId, this.clock());
    await this.invitations.save(invitation);
  }
}
