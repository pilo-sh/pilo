import { generateId } from '@pilo-platform/ids';
import type { RateLimiter } from '@pilo-platform/rate-limit';
import {
  AlreadyProjectMemberError,
  OrganizationConversionRequiredError,
} from '../domain/errors.js';
import { normalizeInvitationEmail, ProjectInvitation } from '../domain/project-invitation.js';
import {
  INVITATION_TTL_DAYS,
  PROJECT_INVITATION_ID_PREFIX,
  PROJECT_PERMISSIONS,
} from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type { ProjectInvitationViews } from './project-invitation-views.js';
import { projectRole } from './project-role.js';
import { PROJECTS_RATE_LIMITS } from './projects.constants.js';
import type {
  AccountDirectory,
  Clock,
  InviteToProjectInput,
  OrganizationDirectory,
  ProjectInvitationRepository,
  ProjectInvitationView,
  ProjectNotifier,
  ProjectRepository,
  ProjectSettingsRepository,
  TokenGenerator,
} from './projects.types.js';

// Invites an email to a project with a project role (project.share): members of the
// organization or guests from outside it. Inviting an email with a pending invitation sends
// a new link with the new role.
export class InviteToProject {
  constructor(
    private readonly deps: {
      access: ProjectAccess;
      projects: ProjectRepository;
      invitations: ProjectInvitationRepository;
      organizations: OrganizationDirectory;
      settings: ProjectSettingsRepository;
      accounts: AccountDirectory;
      tokens: TokenGenerator;
      notifier: ProjectNotifier;
      rateLimiter: RateLimiter;
      views: ProjectInvitationViews;
      clock?: Clock;
    },
  ) {}

  async execute(input: InviteToProjectInput): Promise<ProjectInvitationView> {
    const { access, projects, invitations, organizations, settings, accounts, tokens } = this.deps;
    const caller = await access.project(
      input.sessionToken,
      input.projectId,
      PROJECT_PERMISSIONS.share,
    );
    // Sharing invites someone: the PERSONAL organization becomes a team first.
    if (caller.organizationPersonal) {
      throw new OrganizationConversionRequiredError();
    }
    const role = await projectRole(organizations, input.roleId);
    const email = normalizeInvitationEmail(input.email);
    const instance = await settings.get();
    instance.assertInvitationsConfigured();
    await this.deps.rateLimiter.consume(
      PROJECTS_RATE_LIMITS.invitationsPerProject,
      input.projectId,
    );
    const account = await accounts.findByEmail(email);
    if (account && (await projects.findEntry(input.projectId, account.accountId))?.membership) {
      throw new AlreadyProjectMemberError();
    }

    const now = this.deps.clock?.() ?? new Date();
    const token = tokens.generate();
    const reissue = {
      roleId: role.id,
      tokenHash: token.hash,
      invitedBy: caller.person.accountId,
      now,
    };
    let invitation = await invitations.findPendingByEmail(input.projectId, email);
    if (!invitation) {
      const issued = ProjectInvitation.issue({
        id: generateId(PROJECT_INVITATION_ID_PREFIX),
        projectId: caller.project.id,
        organizationId: caller.project.organizationId,
        email,
        ...reissue,
      });
      if ((await invitations.insert(issued)) === 'saved') {
        invitation = issued;
      } else {
        // A concurrent invitation of the same email won: reissue it instead.
        invitation = await invitations.findPendingByEmail(input.projectId, email);
      }
    }
    if (!invitation) {
      throw new Error('Pending project invitation disappeared');
    }
    if (invitation.toState().tokenHash !== token.hash) {
      invitation.reissue(reissue);
      await invitations.save(invitation);
    }

    await this.deps.notifier.sendInvitation({
      to: email,
      projectName: caller.project.toState().name,
      // A team: always named.
      organizationName: caller.organizationName ?? '',
      inviterName: caller.person.firstName,
      roleName: role.name,
      invitationUrl: instance.invitationUrl(token.token),
      expiresInDays: INVITATION_TTL_DAYS,
    });
    return this.deps.views.describeOne(invitation, now);
  }
}
