import { PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type {
  AccountDirectory,
  ProjectAccessRequestRepository,
  ProjectAccessRequestView,
  ProjectInput,
} from './projects.types.js';

// Pending access requests of a project (project.share).
export class ListProjectAccessRequests {
  constructor(
    private readonly access: ProjectAccess,
    private readonly requests: ProjectAccessRequestRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async execute(input: ProjectInput): Promise<ProjectAccessRequestView[]> {
    await this.access.project(input.sessionToken, input.projectId, PROJECT_PERMISSIONS.share);
    const requests = await this.requests.listPending(input.projectId);
    const profiles = await this.accounts.profiles(requests.map((request) => request.accountId));
    return requests.map((request) => ({
      request,
      profile: profiles.find((profile) => profile.accountId === request.accountId) ?? null,
    }));
  }
}
