import { fillPage, type PageSlice } from '@pilo/pagination';
import type { ProjectAccess } from './project-access.js';
import type {
  OrganizationDirectory,
  OrganizationMembership,
  PageInput,
  ProjectEntry,
  ProjectRepository,
  ProjectView,
  SessionInput,
} from './projects.types.js';

// One page of the projects shared with the person in organizations they are not a member of
// (guests), most recently changed first.
export class ListSharedProjects {
  constructor(
    private readonly access: ProjectAccess,
    private readonly projects: ProjectRepository,
    private readonly organizations: OrganizationDirectory,
  ) {}

  async execute(input: SessionInput & PageInput): Promise<PageSlice<ProjectView>> {
    const person = await this.access.person(input.sessionToken);
    const projectRoles = await this.access.projectRoles();
    // Asked once per organization, however many queries fill the page.
    const memberships = new Map<string, OrganizationMembership | null>();
    const entryOf = new Map<ProjectView, ProjectEntry>();
    return fillPage(input.page, {
      read: (request) => this.projects.listPageForMember(person.accountId, {}, request),
      // The projects of the person's own organizations are left out here: who belongs to an
      // organization is the organizations domain's to say, not this query's.
      describe: async (entries) => {
        const unknown = [...new Set(entries.map((entry) => entry.project.organizationId))].filter(
          (id) => !memberships.has(id),
        );
        await Promise.all(
          unknown.map(async (id) => {
            memberships.set(id, await this.organizations.membership(id, person.accountId));
          }),
        );
        return entries.flatMap((entry) => {
          const organization = memberships.get(entry.project.organizationId);
          const view =
            organization && !organization.role
              ? this.access.view(entry, organization, projectRoles)
              : null;
          if (view) {
            entryOf.set(view, entry);
          }
          return view ?? [];
        });
      },
      rowOf: (view) => entryOf.get(view),
    });
  }
}
