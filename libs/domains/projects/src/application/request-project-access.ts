import { generateId } from '@pilo-platform/ids';
import type { RateLimiter } from '@pilo-platform/rate-limit';
import { AlreadyHasAccessError, ProjectNotFoundError } from '../domain/errors.js';
import { effectiveProjectPermissions } from '../domain/project-access.js';
import { ProjectAccessRequest } from '../domain/project-access-request.js';
import type { Project } from '../domain/project.js';
import {
  PROJECT_ACCESS_REQUEST_ID_PREFIX,
  PROJECT_PERMISSIONS,
} from '../domain/projects.constants.js';
import type { RoleGrant } from '../domain/projects.types.js';
import type { ProjectAccess } from './project-access.js';
import { PROJECTS_RATE_LIMITS } from './projects.constants.js';
import type {
  AccountDirectory,
  AccountProfile,
  Clock,
  OrganizationDirectory,
  ProjectAccessRequestRepository,
  ProjectInput,
  ProjectMemberRepository,
  ProjectNotifier,
  ProjectRepository,
  ProjectSettingsRepository,
  RequestProjectAccessResult,
} from './projects.types.js';

// A person with access asks to see a project they know the id of (e.g. from a link). People
// who can share it are emailed. Asking again returns the pending request.
export class RequestProjectAccess {
  constructor(
    private readonly deps: {
      access: ProjectAccess;
      projects: ProjectRepository;
      members: ProjectMemberRepository;
      requests: ProjectAccessRequestRepository;
      organizations: OrganizationDirectory;
      settings: ProjectSettingsRepository;
      accounts: AccountDirectory;
      notifier: ProjectNotifier;
      rateLimiter: RateLimiter;
      clock?: Clock;
    },
  ) {}

  async execute(input: ProjectInput & { message?: string }): Promise<RequestProjectAccessResult> {
    const { access, projects, requests, organizations, settings } = this.deps;
    const person = await access.person(input.sessionToken);
    const entry = await projects.findEntry(input.projectId, person.accountId);
    const organization = entry
      ? await organizations.membership(entry.project.organizationId, person.accountId)
      : null;
    // Projects of a PERSONAL organization are not shared: nothing to ask, nothing revealed.
    if (!entry || !organization || organization.personal) {
      throw new ProjectNotFoundError();
    }
    if (access.view(entry, organization, await access.projectRoles())) {
      throw new AlreadyHasAccessError();
    }
    const instance = await settings.get();
    instance.assertAccessRequestsConfigured();
    const profile = await this.profile(person.accountId);
    const pending = await requests.findPending(input.projectId, person.accountId);
    if (pending) {
      return { request: pending, profile, created: false };
    }
    await this.deps.rateLimiter.consume(
      PROJECTS_RATE_LIMITS.accessRequestsPerAccount,
      person.accountId,
    );
    const request = ProjectAccessRequest.create({
      id: generateId(PROJECT_ACCESS_REQUEST_ID_PREFIX),
      projectId: entry.project.id,
      organizationId: entry.project.organizationId,
      accountId: person.accountId,
      message: input.message,
      now: this.deps.clock?.() ?? new Date(),
    });
    if ((await requests.insert(request)) === 'pending_exists') {
      const concurrent = await requests.findPending(input.projectId, person.accountId);
      if (concurrent) {
        return { request: concurrent, profile, created: false };
      }
    }

    const reviewUrl = instance.accessRequestUrl(entry.project.id, request.id);
    const reviewers = await this.reviewers(entry.project);
    await Promise.all(
      reviewers.map((reviewer) =>
        this.deps.notifier.sendAccessRequest({
          to: reviewer.email,
          locale: reviewer.locale,
          projectName: entry.project.toState().name,
          requesterName: person.firstName,
          requesterEmail: person.email,
          message: request.toState().message ?? '',
          reviewUrl,
        }),
      ),
    );
    return { request, profile, created: true };
  }

  private async profile(accountId: string): Promise<AccountProfile | null> {
    const [profile] = await this.deps.accounts.profiles([accountId]);
    return profile ?? null;
  }

  // People holding project.share on the project: organization members and project members.
  private async reviewers(project: Project): Promise<AccountProfile[]> {
    const [organizationMembers, projectMembers, projectRoles] = await Promise.all([
      this.deps.organizations.members(project.organizationId),
      this.deps.members.list(project),
      this.deps.organizations.projectRoles(),
    ]);
    const organizationRoles = new Map(
      organizationMembers.map((member) => [member.accountId, member.role]),
    );
    const projectRolesByAccount = new Map<string, RoleGrant | null>(
      projectMembers.map((member) => [
        member.accountId,
        projectRoles.find((role) => role.id === member.roleId) ?? null,
      ]),
    );
    const accountIds = [...new Set([...organizationRoles.keys(), ...projectRolesByAccount.keys()])];
    const allowed = accountIds.filter((accountId) =>
      effectiveProjectPermissions({
        project,
        organizationRole: organizationRoles.get(accountId) ?? null,
        projectRole: projectRolesByAccount.get(accountId) ?? null,
      }).includes(PROJECT_PERMISSIONS.share),
    );
    return this.deps.accounts.profiles(allowed);
  }
}
