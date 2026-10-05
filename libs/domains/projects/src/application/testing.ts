import { ProjectMember } from '../domain/project-member.js';
import { ProjectSettings } from '../domain/project-settings.js';
import { Project } from '../domain/project.js';
import type {
  Person,
  ProjectMemberState,
  ProjectState,
  RoleGrant,
} from '../domain/projects.types.js';
import type {
  AccountDirectory,
  AccountProfile,
  OrganizationDirectory,
  OrganizationMembership,
  PersonResolver,
  ProjectEntry,
  ProjectMemberRepository,
  ProjectPinRepository,
  ProjectRepository,
  ProjectSettingsRepository,
} from './projects.types.js';
import { PROJECT_ROLES } from './testing.constants.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).

export class InMemoryOrganizationDirectory implements OrganizationDirectory {
  // organizationId → name; organizationId:accountId → role.
  readonly names = new Map<string, string>();
  readonly roles = new Map<string, RoleGrant>();

  addMember(organizationId: string, accountId: string, role: RoleGrant): void {
    this.roles.set(`${organizationId}:${accountId}`, role);
  }

  async membership(
    organizationId: string,
    accountId: string,
  ): Promise<OrganizationMembership | null> {
    const organizationName = this.names.get(organizationId);
    if (organizationName === undefined) {
      return null;
    }
    return { organizationName, role: this.roles.get(`${organizationId}:${accountId}`) ?? null };
  }

  async projectRoles(): Promise<RoleGrant[]> {
    return Object.values(PROJECT_ROLES);
  }

  creatorRoleId(): string {
    return PROJECT_ROLES.editor.id;
  }
}

export class InMemoryPeople implements PersonResolver, AccountDirectory {
  readonly people = new Map<string, Person>();

  add(token: string, accountId: string, hasAccess = true): void {
    const firstName = token.charAt(0).toUpperCase() + token.slice(1);
    this.people.set(token, { accountId, email: `${token}@example.com`, firstName, hasAccess });
  }

  async resolve(sessionToken: string): Promise<Person | null> {
    return this.people.get(sessionToken) ?? null;
  }

  async profiles(accountIds: string[]): Promise<AccountProfile[]> {
    return [...this.people.values()]
      .filter((person) => accountIds.includes(person.accountId))
      .map((person) => ({
        accountId: person.accountId,
        email: person.email,
        firstName: person.firstName,
        avatarUrl: null,
        locale: 'fr',
      }));
  }
}

export class InMemoryProjectMembers implements ProjectMemberRepository {
  readonly rows = new Map<string, ProjectMemberState>();

  async list(project: Project) {
    return [...this.rows.values()]
      .filter((row) => row.projectId === project.id)
      .map((row) => ProjectMember.restore(row));
  }

  async findById(project: Project, memberId: string) {
    const row = this.rows.get(memberId);
    return row?.projectId === project.id ? ProjectMember.restore(row) : null;
  }

  async insert(_project: Project, member: ProjectMember) {
    const state = member.toState();
    if (
      [...this.rows.values()].some(
        (row) => row.projectId === state.projectId && row.accountId === state.accountId,
      )
    ) {
      return false;
    }
    this.rows.set(state.id, state);
    return true;
  }

  async save(_project: Project, member: ProjectMember) {
    this.rows.set(member.id, member.toState());
  }

  async delete(_project: Project, memberId: string) {
    this.rows.delete(memberId);
  }
}

export class InMemoryPins implements ProjectPinRepository {
  readonly pins = new Set<string>();

  async pin(accountId: string, projectId: string) {
    this.pins.add(`${accountId}:${projectId}`);
  }

  async unpin(accountId: string, projectId: string) {
    this.pins.delete(`${accountId}:${projectId}`);
  }
}

export class InMemoryProjects implements ProjectRepository {
  readonly rows = new Map<string, ProjectState>();

  constructor(
    private readonly members: InMemoryProjectMembers,
    private readonly pins: InMemoryPins,
  ) {}

  private entry(row: ProjectState, accountId: string): ProjectEntry {
    const membership = [...this.members.rows.values()].find(
      (member) => member.projectId === row.id && member.accountId === accountId,
    );
    return {
      project: Project.restore(row),
      membership: membership ? ProjectMember.restore(membership) : null,
      pinned: this.pins.pins.has(`${accountId}:${row.id}`),
    };
  }

  private live() {
    return [...this.rows.values()]
      .filter((row) => row.deletedAt === null)
      .toSorted((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async findEntry(projectId: string, accountId: string) {
    const row = this.live().find((candidate) => candidate.id === projectId);
    return row ? this.entry(row, accountId) : null;
  }

  async listForOrganization(organizationId: string, accountId: string) {
    return this.live()
      .filter((row) => row.organizationId === organizationId)
      .map((row) => this.entry(row, accountId));
  }

  async listForMember(accountId: string) {
    return this.live()
      .map((row) => this.entry(row, accountId))
      .filter((entry) => entry.membership !== null);
  }

  async create(project: Project, creator: ProjectMember) {
    this.rows.set(project.id, project.toState());
    this.members.rows.set(creator.id, creator.toState());
  }

  async save(project: Project) {
    this.rows.set(project.id, project.toState());
  }
}

export class InMemoryProjectSettings implements ProjectSettingsRepository {
  state = ProjectSettings.initial().toState();

  async get() {
    return ProjectSettings.restore(this.state);
  }

  async save(settings: ProjectSettings) {
    this.state = settings.toState();
  }
}
