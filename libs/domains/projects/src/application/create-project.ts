import { generateId } from '@pilo-platform/ids';
import { OrganizationNotFoundError, PermissionDeniedError } from '../domain/errors.js';
import { ProjectMember } from '../domain/project-member.js';
import { Project } from '../domain/project.js';
import {
  PROJECT_ID_PREFIX,
  PROJECT_MEMBER_ID_PREFIX,
  PROJECTS_CREATE_PERMISSION,
} from '../domain/projects.constants.js';
import type { ProjectAccess } from './project-access.js';
import type {
  Clock,
  CreateProjectInput,
  OrganizationDirectory,
  ProjectRepository,
  ProjectSettingsRepository,
  ProjectView,
} from './projects.types.js';

// Members holding `projects.create` create projects; the creator becomes a project member
// with the creator role, so that they keep access to a restricted project.
export class CreateProject {
  constructor(
    private readonly access: ProjectAccess,
    private readonly projects: ProjectRepository,
    private readonly settings: ProjectSettingsRepository,
    private readonly organizations: OrganizationDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CreateProjectInput): Promise<ProjectView> {
    const person = await this.access.person(input.sessionToken);
    const organization = await this.access.organization(input.organizationId, person.accountId);
    // Guests of some projects do not see the organization itself.
    if (!organization.role) {
      throw new OrganizationNotFoundError();
    }
    if (!organization.role.permissions.includes(PROJECTS_CREATE_PERMISSION)) {
      throw new PermissionDeniedError(PROJECTS_CREATE_PERMISSION);
    }
    const now = this.clock();
    const project = Project.create({
      id: generateId(PROJECT_ID_PREFIX),
      organizationId: input.organizationId,
      name: input.name,
      visibility: input.visibility ?? (await this.settings.get()).defaultVisibility,
      externalReference: input.externalReference,
      metadata: input.metadata,
      createdBy: person.accountId,
      now,
    });
    const creator = ProjectMember.create({
      id: generateId(PROJECT_MEMBER_ID_PREFIX),
      projectId: project.id,
      organizationId: project.organizationId,
      accountId: person.accountId,
      roleId: this.organizations.creatorRoleId(),
      now,
    });
    await this.projects.create(project, creator);
    const {
      person: _person,
      organizationRole: _role,
      ...view
    } = await this.access.project(input.sessionToken, project.id);
    return view;
  }
}
