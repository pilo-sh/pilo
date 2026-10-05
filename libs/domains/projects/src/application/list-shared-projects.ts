import type { ProjectAccess } from './project-access.js';
import type {
  OrganizationDirectory,
  ProjectRepository,
  ProjectView,
  SessionInput,
} from './projects.types.js';

// Projects shared with the person in organizations they are not a member of (guests).
export class ListSharedProjects {
  constructor(
    private readonly access: ProjectAccess,
    private readonly projects: ProjectRepository,
    private readonly organizations: OrganizationDirectory,
  ) {}

  async execute(input: SessionInput): Promise<ProjectView[]> {
    const person = await this.access.person(input.sessionToken);
    const entries = await this.projects.listForMember(person.accountId);
    const organizationIds = [...new Set(entries.map((entry) => entry.project.organizationId))];
    const memberships = new Map(
      await Promise.all(
        organizationIds.map(
          async (id) => [id, await this.organizations.membership(id, person.accountId)] as const,
        ),
      ),
    );
    const projectRoles = await this.access.projectRoles();
    return entries.flatMap((entry) => {
      const organization = memberships.get(entry.project.organizationId);
      if (!organization || organization.role) {
        return [];
      }
      return this.access.view(entry, organization, projectRoles) ?? [];
    });
  }
}
