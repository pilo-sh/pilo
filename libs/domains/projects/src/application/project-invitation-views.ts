import { InvitationNotFoundError } from '../domain/errors.js';
import type { ProjectInvitation } from '../domain/project-invitation.js';
import type {
  AccountDirectory,
  OrganizationDirectory,
  ProjectInvitationView,
  ProjectRepository,
} from './projects.types.js';

// Describes project invitations with their role, project, organization and inviter.
export class ProjectInvitationViews {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly organizations: OrganizationDirectory,
    private readonly accounts: AccountDirectory,
  ) {}

  async describe(invitations: ProjectInvitation[], now: Date): Promise<ProjectInvitationView[]> {
    const [roles, inviters, projects] = await Promise.all([
      this.organizations.projectRoles(),
      this.accounts.profiles(invitations.map((invitation) => invitation.invitedBy)),
      Promise.all(invitations.map((invitation) => this.projects.findById(invitation.projectId))),
    ]);
    const organizationNames = new Map(
      await Promise.all(
        [...new Set(invitations.map((invitation) => invitation.organizationId))].map(
          async (id) =>
            [id, (await this.organizations.membership(id, ''))?.organizationName] as const,
        ),
      ),
    );
    return invitations.flatMap((invitation, index) => {
      const role = roles.find((candidate) => candidate.id === invitation.roleId);
      const project = projects[index];
      const organizationName = organizationNames.get(invitation.organizationId);
      if (!role || !project || organizationName === undefined) {
        return [];
      }
      return [
        {
          invitation,
          status: invitation.statusAt(now),
          role,
          projectName: project.toState().name,
          organizationName,
          inviterName:
            inviters.find((profile) => profile.accountId === invitation.invitedBy)?.firstName ??
            null,
        },
      ];
    });
  }

  async describeOne(invitation: ProjectInvitation, now: Date): Promise<ProjectInvitationView> {
    const [view] = await this.describe([invitation], now);
    if (!view) {
      throw new InvitationNotFoundError();
    }
    return view;
  }
}
