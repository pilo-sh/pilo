import { OrganizationNotFoundError } from '../domain/errors.js';
import type { ProjectAccess } from './project-access.js';
import type { ProjectRepository, ProjectView, SessionInput } from './projects.types.js';

// Projects of an organization the person can see: all of them for members (restricted ones
// only when allowed), their own projects for guests. To anyone else the organization does not
// exist, exactly like an unknown one (no existence oracle, ADR-013 § 11).
export class ListProjects {
  constructor(
    private readonly access: ProjectAccess,
    private readonly projects: ProjectRepository,
  ) {}

  async execute(input: SessionInput & { organizationId: string }): Promise<ProjectView[]> {
    const person = await this.access.person(input.sessionToken);
    const organization = await this.access.organization(input.organizationId, person.accountId);
    const entries = organization.role
      ? await this.projects.listForOrganization(input.organizationId, person.accountId)
      : (await this.projects.listForMember(person.accountId)).filter(
          (entry) => entry.project.organizationId === input.organizationId,
        );
    if (!organization.role && entries.length === 0) {
      throw new OrganizationNotFoundError();
    }
    const projectRoles = await this.access.projectRoles();
    return entries.flatMap((entry) => this.access.view(entry, organization, projectRoles) ?? []);
  }
}
