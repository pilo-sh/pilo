import { OrganizationNotFoundError } from '../domain/errors.js';
import type {
  OrganizationDirectory,
  ProjectPage,
  ProjectPageCriteria,
  ProjectRepository,
} from './projects.types.js';

// Admin: the projects of an organization, oldest first, paged (#292).
export class ListAdminProjects {
  constructor(
    private readonly organizations: OrganizationDirectory,
    private readonly projects: ProjectRepository,
  ) {}

  async execute(organizationId: string, criteria: ProjectPageCriteria): Promise<ProjectPage> {
    // An organization always has its owner: no member means it does not exist or is deleted.
    if ((await this.organizations.members(organizationId)).length === 0) {
      throw new OrganizationNotFoundError();
    }
    // One more than asked tells whether a next page exists.
    const rows = await this.projects.pageForOrganization(organizationId, {
      ...criteria,
      limit: criteria.limit + 1,
    });
    const items = rows.slice(0, criteria.limit);
    return {
      items,
      nextCursor: rows.length > criteria.limit ? (items.at(-1)?.id ?? null) : null,
    };
  }
}
