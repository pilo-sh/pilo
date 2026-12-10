import { fillPage, type PageRequest, type PageSlice } from '@pilo/pagination';
import { OrganizationNotFoundError } from '../domain/errors.js';
import { PROJECTS_VIEW_ALL_PERMISSION } from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type {
  OrganizationMembership,
  PageInput,
  ProjectEntry,
  ProjectRepository,
  ProjectView,
  SessionInput,
} from './projects.types.js';

// One page of the projects of an organization the person can see, most recently changed first:
// all of them for members (restricted ones only when allowed), their own projects for guests. To
// anyone else the organization does not exist, exactly like an unknown one (no existence oracle,
// ADR-013 § 11).
export class ListProjects {
  constructor(
    private readonly access: ProjectAccess,
    private readonly projects: ProjectRepository,
  ) {}

  async execute(
    input: SessionInput & PageInput & { organizationId: string },
  ): Promise<PageSlice<ProjectView>> {
    const person = await this.access.person(input.sessionToken);
    const organization = await this.access.organization(input.organizationId, person.accountId);
    const read = (request: PageRequest) =>
      this.entries(input.organizationId, person.accountId, organization, request);
    // A guest sees the organization through a project shared with them, and only then.
    let found = organization.role !== null;
    const projectRoles = await this.access.projectRoles();
    const entryOf = new Map<ProjectView, ProjectEntry>();
    const page = await fillPage(input.page, {
      read: async (request) => {
        const rows = await read(request);
        found ||= rows.length > 0;
        return rows;
      },
      // The query already leaves out the restricted projects the person is not in; the rights
      // decide what remains.
      describe: (entries) =>
        entries.flatMap((entry) => {
          const view = this.access.view(entry, organization, projectRoles);
          if (view) {
            entryOf.set(view, entry);
          }
          return view ?? [];
        }),
      rowOf: (view) => entryOf.get(view),
    });
    // Nothing after a cursor says nothing of the organization: look from the start.
    if (!found && (input.page.after === undefined || (await read({ limit: 1 })).length === 0)) {
      throw new OrganizationNotFoundError();
    }
    return page;
  }

  private entries(
    organizationId: string,
    accountId: string,
    organization: OrganizationMembership,
    request: PageRequest,
  ) {
    return organization.role
      ? this.projects.listPageForOrganization(
          organizationId,
          accountId,
          { restricted: organization.role.permissions.includes(PROJECTS_VIEW_ALL_PERMISSION) },
          request,
        )
      : this.projects.listPageForMember(accountId, { organizationId }, request);
  }
}
