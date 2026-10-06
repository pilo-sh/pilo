import {
  AccessPendingError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
  ProjectNotFoundError,
} from '../domain/errors.js';
import { effectiveProjectPermissions } from '../domain/project-access.js';
import type { Person, RoleGrant } from '../domain/projects.types.js';
import type {
  OrganizationDirectory,
  OrganizationMembership,
  PersonResolver,
  ProjectEntry,
  ProjectRepository,
  ProjectView,
} from './projects.types.js';

// Who acts, and with which rights on a project. Shared by the use cases.
export class ProjectAccess {
  constructor(
    private readonly persons: PersonResolver,
    private readonly projects: ProjectRepository,
    private readonly organizations: OrganizationDirectory,
  ) {}

  // The person behind the session, with or without access (e.g. to answer an invitation).
  async authenticated(sessionToken: string): Promise<Person> {
    const person = await this.persons.resolve(sessionToken);
    if (!person) {
      throw new PersonNotAuthenticatedError();
    }
    return person;
  }

  async person(sessionToken: string): Promise<Person> {
    const person = await this.authenticated(sessionToken);
    if (!person.hasAccess) {
      throw new AccessPendingError();
    }
    return person;
  }

  // The organization as the person sees it; not found when it does not exist or is deleted.
  async organization(organizationId: string, accountId: string): Promise<OrganizationMembership> {
    const membership = await this.organizations.membership(organizationId, accountId);
    if (!membership) {
      throw new OrganizationNotFoundError();
    }
    return membership;
  }

  // The project as the person sees it, or not found; with a permission to hold, if any.
  async project(
    sessionToken: string,
    projectId: string,
    permission?: string,
  ): Promise<ProjectView & { person: Person; organizationRole: RoleGrant | null }> {
    const person = await this.person(sessionToken);
    const entry = await this.projects.findEntry(projectId, person.accountId);
    const organization = entry
      ? await this.organizations.membership(entry.project.organizationId, person.accountId)
      : null;
    const view =
      entry && organization ? this.view(entry, organization, await this.projectRoles()) : null;
    if (!view) {
      throw new ProjectNotFoundError();
    }
    if (permission !== undefined && !view.permissions.includes(permission)) {
      throw new PermissionDeniedError(permission);
    }
    return { ...view, person, organizationRole: organization?.role ?? null };
  }

  projectRoles(): Promise<RoleGrant[]> {
    return this.organizations.projectRoles();
  }

  // null when the person cannot see the project.
  view(
    entry: ProjectEntry,
    organization: OrganizationMembership,
    projectRoles: RoleGrant[],
  ): ProjectView | null {
    const role = entry.membership
      ? (projectRoles.find((candidate) => candidate.id === entry.membership?.roleId) ?? null)
      : null;
    const permissions = effectiveProjectPermissions({
      project: entry.project,
      organizationRole: organization.role,
      projectRole: role,
    });
    if (permissions.length === 0) {
      return null;
    }
    return {
      project: entry.project,
      organizationName: organization.organizationName,
      organizationPersonal: organization.personal,
      pinned: entry.pinned,
      role,
      permissions,
    };
  }
}
