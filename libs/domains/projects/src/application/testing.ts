import { inMemoryPage, instantKey, type PageKey, type PageRequest } from '@pilo/pagination';
import { type RateLimiter, type RateLimitRule, RateLimitExceededError } from '@pilo/rate-limit';
import { ProjectAccessRequest } from '../domain/project-access-request.js';
import { ProjectInvitation } from '../domain/project-invitation.js';
import { ProjectMember } from '../domain/project-member.js';
import { ProjectSettings } from '../domain/project-settings.js';
import { Project } from '../domain/project.js';
import type {
  Person,
  ProjectAccessRequestState,
  ProjectInvitationState,
  ProjectMemberState,
  ProjectState,
  RoleGrant,
} from '../domain/projects.types.js';
import type {
  AccessGranter,
  AccountDirectory,
  AccountProfile,
  ProjectAccessRequestDecisionEmail,
  ProjectAccessRequestEmail,
  ProjectAccessRequestRepository,
  ProjectInvitationEmail,
  ProjectInvitationRepository,
  ProjectNotifier,
  TokenGenerator,
  WriteResult,
  OrganizationDirectory,
  OrganizationMembership,
  PersonResolver,
  ProjectEntry,
  ProjectMemberRepository,
  ProjectPinRepository,
  ProjectPageCriteria,
  ProjectRepository,
  ProjectSettingsRepository,
} from './projects.types.js';
import { PROJECT_ROLES } from './testing.constants.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).

// Oldest first, then by id: the order of the lists read page by page.
function byAge(row: { createdAt: Date; id: string }): PageKey {
  return [instantKey(row.createdAt), row.id];
}

export class InMemoryOrganizationDirectory implements OrganizationDirectory {
  // organizationId → name (null: PERSONAL); organizationId:accountId → role.
  readonly names = new Map<string, string | null>();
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
    return {
      organizationName,
      personal: organizationName === null,
      role: this.roles.get(`${organizationId}:${accountId}`) ?? null,
    };
  }

  async members(organizationId: string) {
    return [...this.roles.entries()]
      .filter(([key]) => key.startsWith(`${organizationId}:`))
      .map(([key, role]) => ({ accountId: key.slice(organizationId.length + 1), role }));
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

  async findByEmail(email: string): Promise<AccountProfile | null> {
    const person = [...this.people.values()].find((candidate) => candidate.email === email);
    return person ? ((await this.profiles([person.accountId]))[0] ?? null) : null;
  }

  add(token: string, accountId: string, hasAccess = true): void {
    const firstName = token.charAt(0).toUpperCase() + token.slice(1);
    this.people.set(token, {
      accountId,
      email: `${token}@example.com`,
      firstName,
      hasAccess,
      emailVerified: true,
    });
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

  async countByRole() {
    const counts = new Map<string, number>();
    for (const row of this.rows.values()) {
      counts.set(row.roleId, (counts.get(row.roleId) ?? 0) + 1);
    }
    return [...counts].map(([roleId, members]) => ({ roleId, members }));
  }

  private of(project: Project) {
    return [...this.rows.values()]
      .filter((row) => row.projectId === project.id)
      .map((row) => ProjectMember.restore(row));
  }

  async list(project: Project) {
    return this.of(project);
  }

  lastPageRequest: PageRequest | undefined;

  async listPage(project: Project, request: PageRequest) {
    this.lastPageRequest = request;
    return inMemoryPage(this.of(project), request, {
      keyOf: (item) => byAge(item.toState()),
      idOf: (item) => item.id,
    });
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

  async unpinAll(accountId: string) {
    for (const pin of this.pins) {
      if (pin.startsWith(`${accountId}:`)) {
        this.pins.delete(pin);
      }
    }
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

  async findById(projectId: string) {
    const row = this.live().find((candidate) => candidate.id === projectId);
    return row ? Project.restore(row) : null;
  }

  async pageForOrganization(organizationId: string, criteria: ProjectPageCriteria) {
    return this.live()
      .filter(
        (row) =>
          row.organizationId === organizationId &&
          (criteria.after === undefined || row.id > criteria.after),
      )
      .toSorted((a, b) => (a.id < b.id ? -1 : 1))
      .slice(0, criteria.limit)
      .map((row) => Project.restore(row));
  }

  async findEntry(projectId: string, accountId: string) {
    const row = this.live().find((candidate) => candidate.id === projectId);
    return row ? this.entry(row, accountId) : null;
  }

  // What the last page was asked with: a list read page by page never reads more.
  lastPageRequest: PageRequest | undefined;

  private page(entries: ProjectEntry[], request: PageRequest) {
    this.lastPageRequest = request;
    return inMemoryPage(entries, request, {
      keyOf: (entry) => [instantKey(entry.project.toState().updatedAt), entry.project.id],
      idOf: (entry) => entry.project.id,
      descending: true,
    });
  }

  async listPageForOrganization(
    organizationId: string,
    accountId: string,
    scope: { restricted: boolean },
    request: PageRequest,
  ) {
    return this.page(
      this.live()
        .filter((row) => row.organizationId === organizationId)
        .map((row) => this.entry(row, accountId))
        .filter(
          (entry) =>
            scope.restricted ||
            entry.project.visibility === 'organization' ||
            entry.membership !== null,
        ),
      request,
    );
  }

  async listPageForMember(
    accountId: string,
    scope: { organizationId?: string },
    request: PageRequest,
  ) {
    return this.page(
      this.live()
        .filter(
          (row) =>
            scope.organizationId === undefined || row.organizationId === scope.organizationId,
        )
        .map((row) => this.entry(row, accountId))
        .filter((entry) => entry.membership !== null),
      request,
    );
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

function addMember(members: InMemoryProjectMembers, member: ProjectMember): boolean {
  const state = member.toState();
  if (
    [...members.rows.values()].some(
      (row) => row.projectId === state.projectId && row.accountId === state.accountId,
    )
  ) {
    return false;
  }
  members.rows.set(state.id, state);
  return true;
}

export class InMemoryProjectInvitations implements ProjectInvitationRepository {
  readonly rows = new Map<string, ProjectInvitationState>();

  constructor(private readonly members: InMemoryProjectMembers) {}

  private find(predicate: (row: ProjectInvitationState) => boolean) {
    const row = [...this.rows.values()].find(predicate);
    return row ? ProjectInvitation.restore(row) : null;
  }

  async findById(projectId: string, id: string) {
    return this.find((row) => row.projectId === projectId && row.id === id);
  }

  async findPendingByEmail(projectId: string, email: string) {
    return this.find(
      (row) => row.projectId === projectId && row.email === email && row.status === 'pending',
    );
  }

  lastPageRequest: PageRequest | undefined;

  async listPendingPage(projectId: string, request: PageRequest) {
    this.lastPageRequest = request;
    return inMemoryPage(
      [...this.rows.values()]
        .filter((row) => row.projectId === projectId && row.status === 'pending')
        .map((row) => ProjectInvitation.restore(row)),
      request,
      { keyOf: (item) => byAge(item.toState()), idOf: (item) => item.id },
    );
  }

  async findByTokenHash(tokenHash: string) {
    return this.find((row) => row.tokenHash === tokenHash);
  }

  async listWaitingPageForEmail(email: string, now: Date, request: PageRequest) {
    this.lastPageRequest = request;
    return inMemoryPage(
      [...this.rows.values()]
        .filter((row) => row.email === email && row.status === 'pending' && row.expiresAt > now)
        .map((row) => ProjectInvitation.restore(row)),
      request,
      { keyOf: (item) => byAge(item.toState()), idOf: (item) => item.id },
    );
  }

  async insert(invitation: ProjectInvitation): Promise<WriteResult> {
    if (await this.findPendingByEmail(invitation.projectId, invitation.email)) {
      return 'pending_exists';
    }
    this.rows.set(invitation.id, invitation.toState());
    return 'saved';
  }

  async save(invitation: ProjectInvitation) {
    this.rows.set(invitation.id, invitation.toState());
  }

  async accept(invitation: ProjectInvitation, member: ProjectMember) {
    await this.save(invitation);
    return addMember(this.members, member);
  }
}

export class InMemoryProjectAccessRequests implements ProjectAccessRequestRepository {
  readonly rows = new Map<string, ProjectAccessRequestState>();

  constructor(private readonly members: InMemoryProjectMembers) {}

  private find(predicate: (row: ProjectAccessRequestState) => boolean) {
    const row = [...this.rows.values()].find(predicate);
    return row ? ProjectAccessRequest.restore(row) : null;
  }

  async findById(projectId: string, id: string) {
    return this.find((row) => row.projectId === projectId && row.id === id);
  }

  async findOwn(accountId: string, id: string) {
    return this.find((row) => row.accountId === accountId && row.id === id);
  }

  async findPending(projectId: string, accountId: string) {
    return this.find(
      (row) =>
        row.projectId === projectId && row.accountId === accountId && row.status === 'pending',
    );
  }

  lastPageRequest: PageRequest | undefined;

  async listPendingPage(projectId: string, request: PageRequest) {
    this.lastPageRequest = request;
    return inMemoryPage(
      [...this.rows.values()]
        .filter((row) => row.projectId === projectId && row.status === 'pending')
        .map((row) => ProjectAccessRequest.restore(row)),
      request,
      { keyOf: (item) => byAge(item.toState()), idOf: (item) => item.id },
    );
  }

  async insert(request: ProjectAccessRequest): Promise<WriteResult> {
    if (await this.findPending(request.projectId, request.accountId)) {
      return 'pending_exists';
    }
    this.rows.set(request.id, request.toState());
    return 'saved';
  }

  async save(request: ProjectAccessRequest) {
    this.rows.set(request.id, request.toState());
  }

  async accept(request: ProjectAccessRequest, member: ProjectMember) {
    await this.save(request);
    return addMember(this.members, member);
  }
}

// Tokens are predictable in tests: `token-1`, `token-2`… hashed as `hash(token-1)`.
export class SequentialTokens implements TokenGenerator {
  private sequence = 0;

  generate() {
    this.sequence += 1;
    const token = `token-${this.sequence}`;
    return { token, hash: this.hash(token) };
  }

  hash(token: string) {
    return `hash(${token})`;
  }
}

export class RecordingNotifier implements ProjectNotifier {
  readonly invitations: ProjectInvitationEmail[] = [];
  readonly accessRequests: ProjectAccessRequestEmail[] = [];
  readonly decisions: ProjectAccessRequestDecisionEmail[] = [];

  async sendInvitation(email: ProjectInvitationEmail) {
    this.invitations.push(email);
  }

  async sendAccessRequest(email: ProjectAccessRequestEmail) {
    this.accessRequests.push(email);
  }

  async sendAccessRequestDecision(email: ProjectAccessRequestDecisionEmail) {
    this.decisions.push(email);
  }
}

export class RecordingAccessGranter implements AccessGranter {
  readonly granted: string[] = [];

  constructor(private readonly people: InMemoryPeople) {}

  async grantAccess(accountId: string) {
    this.granted.push(accountId);
    for (const person of this.people.people.values()) {
      if (person.accountId === accountId) {
        person.hasAccess = true;
      }
    }
  }
}

export class CountingRateLimiter implements RateLimiter {
  readonly hits = new Map<string, number>();

  async consume(rule: RateLimitRule, subject: string) {
    const key = `${rule.name}:${subject}`;
    const hits = (this.hits.get(key) ?? 0) + 1;
    this.hits.set(key, hits);
    if (hits > rule.limit) {
      throw new RateLimitExceededError(rule.name, rule.windowSeconds);
    }
  }
}
