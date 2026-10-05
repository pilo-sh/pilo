import { generateId } from '@pilo-platform/ids';
import { AccessRequestNotFoundError } from '../domain/errors.js';
import { ProjectMember } from '../domain/project-member.js';
import { PROJECT_MEMBER_ID_PREFIX, PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import { projectRole } from './project-role.js';
import type {
  AccountDirectory,
  Clock,
  OrganizationDirectory,
  ProjectAccessRequestInput,
  ProjectAccessRequestRepository,
  ProjectAccessRequestView,
  ProjectNotifier,
} from './projects.types.js';

// The requester becomes a project member with the chosen project role, and is emailed.
export class AcceptProjectAccessRequest {
  constructor(
    private readonly access: ProjectAccess,
    private readonly requests: ProjectAccessRequestRepository,
    private readonly organizations: OrganizationDirectory,
    private readonly accounts: AccountDirectory,
    private readonly notifier: ProjectNotifier,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(
    input: ProjectAccessRequestInput & { roleId: string },
  ): Promise<ProjectAccessRequestView> {
    const { project, person } = await this.access.project(
      input.sessionToken,
      input.projectId,
      PROJECT_PERMISSIONS.share,
    );
    const request = await this.requests.findById(input.projectId, input.requestId);
    if (!request) {
      throw new AccessRequestNotFoundError();
    }
    const role = await projectRole(this.organizations, input.roleId);
    const now = this.clock();
    request.accept(role.id, person.accountId, now);
    await this.requests.accept(
      request,
      ProjectMember.create({
        id: generateId(PROJECT_MEMBER_ID_PREFIX),
        projectId: project.id,
        organizationId: project.organizationId,
        accountId: request.accountId,
        roleId: role.id,
        now,
      }),
    );
    const [profile] = await this.accounts.profiles([request.accountId]);
    if (profile) {
      await this.notifier.sendAccessRequestDecision({
        to: profile.email,
        locale: profile.locale,
        projectName: project.toState().name,
        accepted: true,
      });
    }
    return { request, profile: profile ?? null };
  }
}
