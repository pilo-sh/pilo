import { pageSlice, type PageSlice } from '@pilo/pagination';
import { PROJECT_PERMISSIONS } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type {
  AccountDirectory,
  PageInput,
  ProjectAccessRequestRepository,
  ProjectAccessRequestView,
  ProjectInput,
} from './projects.types.js';

// One page of the pending access requests of a project (project.share), oldest first.
export class ListProjectAccessRequests {
  constructor(
    private readonly access: ProjectAccess,
    private readonly requests: ProjectAccessRequestRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async execute(input: ProjectInput & PageInput): Promise<PageSlice<ProjectAccessRequestView>> {
    await this.access.project(input.sessionToken, input.projectId, PROJECT_PERMISSIONS.share);
    const page = pageSlice(
      await this.requests.listPendingPage(input.projectId, input.page),
      input.page,
    );
    const profiles = await this.accounts.profiles(page.items.map((request) => request.accountId));
    return {
      items: page.items.map((request) => ({
        request,
        profile: profiles.find((profile) => profile.accountId === request.accountId) ?? null,
      })),
      next: page.next,
    };
  }
}
