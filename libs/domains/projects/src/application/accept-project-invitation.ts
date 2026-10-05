import { generateId } from '@pilo-platform/ids';
import { AccessPendingError } from '../domain/errors.js';
import { ProjectMember } from '../domain/project-member.js';
import { PROJECT_MEMBER_ID_PREFIX } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import { invitationForPerson } from './project-invitation-response.js';
import type {
  AccessGranter,
  Clock,
  InvitationTokenInput,
  ProjectInvitationRepository,
  ProjectSettingsRepository,
  ProjectView,
  TokenGenerator,
} from './projects.types.js';

// Accepting adds the account to the project with the invitation's role. A person still on
// the waitlist gets access when the instance lets project invitations grant it.
export class AcceptProjectInvitation {
  constructor(
    readonly access: ProjectAccess,
    readonly invitations: ProjectInvitationRepository,
    readonly tokens: TokenGenerator,
    private readonly settings: ProjectSettingsRepository,
    private readonly accessGranter: AccessGranter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: InvitationTokenInput): Promise<ProjectView> {
    const { person, invitation } = await invitationForPerson(this, input);
    const grantsAccess = !person.hasAccess && (await this.settings.get()).invitationsGrantAccess;
    if (!person.hasAccess && !grantsAccess) {
      throw new AccessPendingError();
    }
    const now = this.clock();
    invitation.accept(person.accountId, now);
    await this.invitations.accept(
      invitation,
      ProjectMember.create({
        id: generateId(PROJECT_MEMBER_ID_PREFIX),
        projectId: invitation.projectId,
        organizationId: invitation.organizationId,
        accountId: person.accountId,
        roleId: invitation.roleId,
        now,
      }),
    );
    if (grantsAccess) {
      await this.accessGranter.grantAccess(person.accountId);
    }
    const {
      person: _person,
      organizationRole: _role,
      ...view
    } = await this.access.project(input.sessionToken, invitation.projectId);
    return view;
  }
}
