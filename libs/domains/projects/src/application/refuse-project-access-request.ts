import { AccessRequestNotFoundError } from '../domain/errors.js';
import { PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type {
  AccountDirectory,
  Clock,
  ProjectAccessRequestInput,
  ProjectAccessRequestRepository,
  ProjectAccessRequestView,
  ProjectNotifier,
} from './projects.types.js';

// The requester is emailed the refusal.
export class RefuseProjectAccessRequest {
  constructor(
    private readonly access: ProjectAccess,
    private readonly requests: ProjectAccessRequestRepository,
    private readonly accounts: AccountDirectory,
    private readonly notifier: ProjectNotifier,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ProjectAccessRequestInput): Promise<ProjectAccessRequestView> {
    const { project, person } = await this.access.project(
      input.sessionToken,
      input.projectId,
      PROJECT_PERMISSIONS.share,
    );
    const request = await this.requests.findById(input.projectId, input.requestId);
    if (!request) {
      throw new AccessRequestNotFoundError();
    }
    request.refuse(person.accountId, this.clock());
    await this.requests.save(request);
    const [profile] = await this.accounts.profiles([request.accountId]);
    if (profile) {
      await this.notifier.sendAccessRequestDecision({
        to: profile.email,
        locale: profile.locale,
        projectName: project.toState().name,
        accepted: false,
      });
    }
    return { request, profile: profile ?? null };
  }
}
