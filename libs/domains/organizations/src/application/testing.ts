import { inMemoryPage, instantKey, type PageKey, type PageRequest } from '@pilo/pagination';
import { type RateLimiter, type RateLimitRule, RateLimitExceededError } from '@pilo/rate-limit';
import { AccessRequest } from '../domain/access-request.js';
import { Invitation } from '../domain/invitation.js';
import { Membership } from '../domain/membership.js';
import { OrganizationSettings } from '../domain/organization-settings.js';
import {
  memberRemoved,
  memberRoleChanged,
  organizationDeleted,
} from '../domain/organization-activity.js';
import { Organization } from '../domain/organization.js';
import { BUILT_IN_ROLE_IDS, BUILT_IN_ROLES } from '../domain/organizations.constants.js';
import type {
  ActivityEntry,
  AccessRequestState,
  InvitationState,
  MembershipState,
  OrganizationState,
  Person,
  ReportedEvent,
  RoleScope,
  RoleState,
} from '../domain/organizations.types.js';
import { Role } from '../domain/role.js';
import type {
  AccessCursorName,
  ActivityQuery,
  OrganizationActivityRepository,
  AccessGranter,
  AccessRequestDecisionEmail,
  AccessRequestEmail,
  AccessRequestRepository,
  AccountDirectory,
  AccountProfile,
  InvitationEmail,
  InvitationRepository,
  CommerceDirectory,
  CommerceStatus,
  InvitationWriteResult,
  LifetimeRevenue,
  OrganizationNotifier,
  TokenGenerator,
  LockedMemberships,
  MemberAccess,
  MemberPageCriteria,
  MembershipRepository,
  OrganizationCommerce,
  OrganizationListCriteria,
  OrganizationRepository,
  OrganizationSettingsRepository,
  PersonResolver,
  ProjectRoleMembers,
  RoleRepository,
  RoleWriteResult,
  OrganizationLogoStore,
  StoredLogo,
} from './organizations.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).

// Oldest first, then by id: the order of the lists read page by page.
function byAge(row: { createdAt: Date; id: string }): PageKey {
  return [instantKey(row.createdAt), row.id];
}

export function builtInRoleStates(now: Date): RoleState[] {
  return BUILT_IN_ROLES.map((role) => ({
    id: BUILT_IN_ROLE_IDS[role.key],
    key: role.key,
    name: role.name,
    scope: role.scope,
    permissions: [...role.permissions],
    createdAt: now,
    updatedAt: now,
  }));
}

export class InMemoryRoles implements RoleRepository {
  readonly rows = new Map<string, RoleState>();

  constructor(
    now: Date,
    private readonly memberships?: InMemoryMemberships,
  ) {
    for (const state of builtInRoleStates(now)) {
      this.rows.set(state.id, state);
    }
  }

  async list(scope?: RoleScope) {
    return [...this.rows.values()]
      .filter((row) => scope === undefined || row.scope === scope)
      .map((row) => Role.restore(row, this.customOfApplication()));
  }

  async findById(id: string) {
    const row = this.rows.get(id);
    return row ? Role.restore(row, this.customOfApplication()) : null;
  }

  // Every permission of the roles: `Role` keeps the custom ones, for the owner (#473).
  private customOfApplication(): string[] {
    return [...this.rows.values()].flatMap((row) => row.permissions);
  }

  async insert(role: Role): Promise<RoleWriteResult> {
    return this.save(role);
  }

  async save(role: Role): Promise<RoleWriteResult> {
    const state = role.toState();
    const taken = [...this.rows.values()].some(
      (row) => row.id !== state.id && row.scope === state.scope && row.name === state.name,
    );
    if (taken) {
      return 'name_taken';
    }
    this.rows.set(state.id, state);
    return 'saved';
  }

  async memberCounts() {
    const counts = new Map<string, number>();
    for (const row of this.memberships?.rows.values() ?? []) {
      counts.set(row.roleId, (counts.get(row.roleId) ?? 0) + 1);
    }
    return [...counts].map(([roleId, members]) => ({ roleId, members }));
  }

  async delete(id: string) {
    if ([...(this.memberships?.rows.values() ?? [])].some((row) => row.roleId === id)) {
      return 'in_use' as const;
    }
    this.rows.delete(id);
    return 'deleted' as const;
  }
}

export class InMemoryMemberships implements MembershipRepository {
  readonly rows = new Map<string, MembershipState>();
  // What the changes report, as the database repository writes it with them.
  readonly reported: ReportedEvent[] = [];

  private of(organizationId: string) {
    return [...this.rows.values()]
      .filter((row) => row.organizationId === organizationId)
      .map((row) => Membership.restore(row));
  }

  async list(organizationId: string) {
    return this.of(organizationId);
  }

  // What the last page was asked with: a list read page by page never reads more.
  lastPageRequest: PageRequest | undefined;

  async listPage(organizationId: string, request: PageRequest) {
    this.lastPageRequest = request;
    return inMemoryPage(this.of(organizationId), request, {
      keyOf: (item) => byAge(item.toState()),
      idOf: (item) => item.id,
    });
  }

  async page(organizationId: string, criteria: MemberPageCriteria) {
    return [...this.rows.values()]
      .filter(
        (row) =>
          row.organizationId === organizationId &&
          (criteria.after === undefined || row.id > criteria.after),
      )
      .toSorted((a, b) => (a.id < b.id ? -1 : 1))
      .slice(0, criteria.limit)
      .map((row) => Membership.restore(row));
  }

  async isMember(organizationId: string, accountId: string) {
    return [...this.rows.values()].some(
      (row) => row.organizationId === organizationId && row.accountId === accountId,
    );
  }

  // Adds a membership unless the account is already a member.
  add(membership: Membership): boolean {
    const state = membership.toState();
    if (
      [...this.rows.values()].some(
        (row) => row.organizationId === state.organizationId && row.accountId === state.accountId,
      )
    ) {
      return false;
    }
    this.rows.set(state.id, state);
    return true;
  }

  change<T>(organizationId: string, work: (members: LockedMemberships) => Promise<T>): Promise<T> {
    const inOrganization = (id: string) => {
      const row = this.rows.get(id);
      return row?.organizationId === organizationId ? row : undefined;
    };
    return work({
      findById: async (id) => {
        const row = inOrganization(id);
        return row ? Membership.restore(row) : null;
      },
      countWithRole: async (roleId) =>
        [...this.rows.values()].filter(
          (row) => row.organizationId === organizationId && row.roleId === roleId,
        ).length,
      save: async (membership, actorAccountId) => {
        const before = inOrganization(membership.id);
        this.rows.set(membership.id, membership.toState());
        if (before) {
          this.reported.push(
            ...memberRoleChanged(before, membership.toState(), actorAccountId ?? null),
          );
        }
      },
      delete: async (id, actorAccountId) => {
        const row = inOrganization(id);
        if (row) {
          this.rows.delete(id);
          this.reported.push(memberRemoved(row, actorAccountId ?? null, new Date()));
        }
      },
    });
  }
}

export class InMemoryOrganizations implements OrganizationRepository {
  readonly rows = new Map<string, OrganizationState>();
  // What the deletions report, as the database repository writes it with them.
  readonly reported: ReportedEvent[] = [];
  readonly autoCreatedFor = new Set<string>();
  // Simulates a concurrent first visit that creates the organization just before ours.
  concurrentAutoCreation?: { organization: Organization; owner: Membership };

  constructor(
    private readonly memberships: InMemoryMemberships,
    private readonly roles: InMemoryRoles,
  ) {}

  lastPageRequest: PageRequest | undefined;

  async listPageForAccount(accountId: string, request: PageRequest, namedBy: AccessCursorName) {
    this.lastPageRequest = request;
    return inMemoryPage(await this.accessesOf(accountId), request, {
      keyOf: (access) => byAge(access.membership.toState()),
      idOf: (access) =>
        namedBy === 'organization' ? access.organization.id : access.membership.id,
    });
  }

  async standingOf(accountId: string) {
    const accesses = await this.accessesOf(accountId);
    return {
      member: accesses.length > 0,
      personal: accesses.some((access) => access.organization.isPersonal),
    };
  }

  async listForAccount(accountId: string) {
    return this.accessesOf(accountId);
  }

  private async accessesOf(accountId: string) {
    const memberships = [...this.memberships.rows.values()].filter(
      (row) => row.accountId === accountId,
    );
    const accesses = await Promise.all(
      memberships.map((row) => this.findAccess(row.organizationId, accountId)),
    );
    return accesses.filter((access): access is MemberAccess => access !== null);
  }

  async findAccess(organizationId: string, accountId: string) {
    const organization = this.rows.get(organizationId);
    const membership = [...this.memberships.rows.values()].find(
      (row) => row.organizationId === organizationId && row.accountId === accountId,
    );
    const role = membership ? await this.roles.findById(membership.roleId) : null;
    if (!organization || organization.deletedAt !== null || !membership || !role) {
      return null;
    }
    return {
      organization: Organization.restore(organization),
      membership: Membership.restore(membership),
      role,
    };
  }

  async findById(organizationId: string) {
    const row = this.rows.get(organizationId);
    return row && row.deletedAt === null ? Organization.restore(row) : null;
  }

  async findSummary(organizationId: string) {
    const row = this.rows.get(organizationId);
    return row && row.deletedAt === null ? { kind: row.kind, name: row.name } : null;
  }

  async createPersonal(organization: Organization, owner: Membership) {
    const exists = [...this.rows.values()].some(
      (row) =>
        row.kind === 'PERSONAL' && row.deletedAt === null && row.createdBy === owner.accountId,
    );
    if (exists) {
      return false;
    }
    await this.create(organization, owner);
    return true;
  }

  async create(organization: Organization, owner: Membership) {
    this.rows.set(organization.id, organization.toState());
    this.memberships.rows.set(owner.id, owner.toState());
  }

  async createAutomatically(organization: Organization, owner: Membership) {
    if (this.concurrentAutoCreation) {
      const concurrent = this.concurrentAutoCreation;
      this.concurrentAutoCreation = undefined;
      await this.createAutomatically(concurrent.organization, concurrent.owner);
    }
    if (this.autoCreatedFor.has(owner.accountId)) {
      return false;
    }
    this.autoCreatedFor.add(owner.accountId);
    await this.create(organization, owner);
    return true;
  }

  async save(organization: Organization) {
    this.rows.set(organization.id, organization.toState());
  }

  async delete(organization: Organization) {
    if (this.rows.get(organization.id)?.deletedAt === null) {
      this.reported.push(...organizationDeleted(organization.toState()));
    }
    await this.save(organization);
  }

  async list(criteria: OrganizationListCriteria) {
    const memberships = [...this.memberships.rows.values()];
    const membersOf = (organizationId: string) =>
      memberships
        .filter((row) => row.organizationId === organizationId)
        .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const ownerOf = (organizationId: string) =>
      membersOf(organizationId).find((row) => row.roleId === BUILT_IN_ROLE_IDS.owner)?.accountId ??
      null;
    return [...this.rows.values()]
      .filter(
        (row) =>
          row.deletedAt === null &&
          (criteria.before === undefined || row.id < criteria.before) &&
          (criteria.organizationId === undefined || row.id === criteria.organizationId) &&
          (criteria.organizationIds === undefined || criteria.organizationIds.includes(row.id)) &&
          !(criteria.excludeOrganizationIds ?? []).includes(row.id) &&
          (criteria.nameContains === undefined ||
            (row.name ?? '').toLowerCase().includes(criteria.nameContains.toLowerCase())) &&
          (criteria.ownerAccountId === undefined ||
            membersOf(row.id).some(
              (member) =>
                member.accountId === criteria.ownerAccountId &&
                member.roleId === BUILT_IN_ROLE_IDS.owner,
            )),
      )
      .toSorted((a, b) => b.id.localeCompare(a.id))
      .slice(0, criteria.limit)
      .map((row) => ({
        organization: Organization.restore(row),
        ownerAccountId: ownerOf(row.id),
        memberCount: membersOf(row.id).length,
      }));
  }
}

export class InMemoryOrganizationSettings implements OrganizationSettingsRepository {
  state = OrganizationSettings.initial().toState();

  async get() {
    return OrganizationSettings.restore(this.state);
  }

  async save(settings: OrganizationSettings) {
    this.state = settings.toState();
  }
}

export class InMemoryPeople implements PersonResolver, AccountDirectory {
  readonly people = new Map<string, Person>();

  // A verified email address unless told otherwise, like a person who signed up with a code.
  add(
    token: string,
    person: Omit<Person, 'email' | 'emailVerified'> & { email?: string; emailVerified?: boolean },
  ): void {
    this.people.set(token, {
      ...person,
      email: person.email ?? `${person.accountId}@example.com`,
      emailVerified: person.emailVerified ?? true,
    });
  }

  async resolve(sessionToken: string): Promise<Person | null> {
    const person = this.people.get(sessionToken);
    return person ? { ...person } : null;
  }

  async profiles(accountIds: string[]): Promise<AccountProfile[]> {
    return [...this.people.values()]
      .filter((person) => accountIds.includes(person.accountId))
      .map((person) => this.profile(person));
  }

  async findByEmail(email: string): Promise<AccountProfile | null> {
    const person = [...this.people.values()].find((candidate) => candidate.email === email);
    return person ? this.profile(person) : null;
  }

  private profile(person: Person): AccountProfile {
    return {
      accountId: person.accountId,
      email: person.email,
      firstName: person.firstName,
      avatarUrl: null,
      locale: 'fr',
    };
  }
}

export class InMemoryInvitations implements InvitationRepository {
  readonly rows = new Map<string, InvitationState>();

  constructor(private readonly memberships: InMemoryMemberships) {}

  private find(predicate: (row: InvitationState) => boolean) {
    const row = [...this.rows.values()].find(predicate);
    return row ? Invitation.restore(row) : null;
  }

  async findById(organizationId: string, id: string) {
    return this.find((row) => row.organizationId === organizationId && row.id === id);
  }

  async findPendingByEmail(organizationId: string, email: string) {
    return this.find(
      (row) =>
        row.organizationId === organizationId && row.email === email && row.status === 'pending',
    );
  }

  // What the last page was asked with: a list read page by page never reads more.
  lastPageRequest: PageRequest | undefined;

  async listPendingPage(organizationId: string, request: PageRequest) {
    this.lastPageRequest = request;
    return inMemoryPage(
      [...this.rows.values()]
        .filter((row) => row.organizationId === organizationId && row.status === 'pending')
        .map((row) => Invitation.restore(row)),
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
        .map((row) => Invitation.restore(row)),
      request,
      { keyOf: (item) => byAge(item.toState()), idOf: (item) => item.id },
    );
  }

  async findByIdForEmail(id: string, email: string) {
    return this.find((row) => row.id === id && row.email === email);
  }

  async insert(invitation: Invitation): Promise<InvitationWriteResult> {
    const state = invitation.toState();
    if (await this.findPendingByEmail(state.organizationId, state.email)) {
      return 'pending_exists';
    }
    this.rows.set(state.id, state);
    return 'saved';
  }

  async save(invitation: Invitation) {
    this.rows.set(invitation.id, invitation.toState());
  }

  async accept(invitation: Invitation, membership: Membership) {
    await this.save(invitation);
    return this.memberships.add(membership);
  }
}

export class InMemoryAccessRequests implements AccessRequestRepository {
  readonly rows = new Map<string, AccessRequestState>();

  constructor(private readonly memberships: InMemoryMemberships) {}

  private find(predicate: (row: AccessRequestState) => boolean) {
    const row = [...this.rows.values()].find(predicate);
    return row ? AccessRequest.restore(row) : null;
  }

  async findById(organizationId: string, id: string) {
    return this.find((row) => row.organizationId === organizationId && row.id === id);
  }

  async findOwn(accountId: string, id: string) {
    return this.find((row) => row.accountId === accountId && row.id === id);
  }

  async findPending(organizationId: string, accountId: string) {
    return this.find(
      (row) =>
        row.organizationId === organizationId &&
        row.accountId === accountId &&
        row.status === 'pending',
    );
  }

  async listPendingOf(accountId: string) {
    return [...this.rows.values()]
      .filter((row) => row.accountId === accountId && row.status === 'pending')
      .map((row) => AccessRequest.restore(row));
  }

  lastPageRequest: PageRequest | undefined;

  async listPendingPage(organizationId: string, request: PageRequest) {
    this.lastPageRequest = request;
    return inMemoryPage(
      [...this.rows.values()]
        .filter((row) => row.organizationId === organizationId && row.status === 'pending')
        .map((row) => AccessRequest.restore(row)),
      request,
      { keyOf: (item) => byAge(item.toState()), idOf: (item) => item.id },
    );
  }

  async insert(request: AccessRequest): Promise<InvitationWriteResult> {
    const state = request.toState();
    if (await this.findPending(state.organizationId, state.accountId)) {
      return 'pending_exists';
    }
    this.rows.set(state.id, state);
    return 'saved';
  }

  async save(request: AccessRequest) {
    this.rows.set(request.id, request.toState());
  }

  async accept(request: AccessRequest, membership: Membership) {
    await this.save(request);
    return this.memberships.add(membership);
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

export class RecordingNotifier implements OrganizationNotifier {
  readonly invitations: InvitationEmail[] = [];
  readonly accessRequests: AccessRequestEmail[] = [];
  readonly decisions: AccessRequestDecisionEmail[] = [];

  async sendInvitation(email: InvitationEmail) {
    this.invitations.push(email);
  }

  async sendAccessRequest(email: AccessRequestEmail) {
    this.accessRequests.push(email);
  }

  async sendAccessRequestDecision(email: AccessRequestDecisionEmail) {
    this.decisions.push(email);
  }
}

export class RecordingAccessGranter implements AccessGranter {
  readonly granted: string[] = [];

  constructor(private readonly people?: InMemoryPeople) {}

  async grantAccess(accountId: string) {
    this.granted.push(accountId);
    for (const person of this.people?.people.values() ?? []) {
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

// Billing and catalog's view of organizations: set by the tests.
export class InMemoryCommerce implements CommerceDirectory {
  readonly rows = new Map<string, OrganizationCommerce>();

  async commerceOf(organizationIds: string[]) {
    return new Map(
      organizationIds.flatMap((id) => {
        const row = this.rows.get(id);
        return row ? [[id, row] as const] : [];
      }),
    );
  }

  readonly revenue = new Map<string, LifetimeRevenue[]>();

  async revenueOf(organizationId: string) {
    return this.revenue.get(organizationId) ?? [];
  }

  // Ranked by the MRR they hold in that currency (revenue alike, in this fake).
  async rank(_by: 'mrr' | 'revenue', currency: string, limit: number) {
    return [...this.rows]
      .map(([id, row]) => ({
        id,
        amount: row.mrr.find((entry) => entry.currency === currency)?.amount ?? 0,
      }))
      .filter((entry) => entry.amount > 0)
      .toSorted((a, b) => b.amount - a.amount)
      .slice(0, limit)
      .map((entry) => entry.id);
  }

  async scope(status: CommerceStatus) {
    const paying = [...this.rows].filter(([, row]) => row.status !== 'FREE');
    if (status === 'FREE') {
      return { organizationIds: paying.map(([id]) => id), exclude: true };
    }
    return {
      organizationIds: paying.flatMap(([id, row]) => (row.status === status ? [id] : [])),
      exclude: false,
    };
  }
}

// Project members per project role, as the projects domain would count them.
export class FakeProjectRoleMembers implements ProjectRoleMembers {
  readonly counts = new Map<string, number>();

  async countByRole() {
    return [...this.counts].map(([roleId, members]) => ({ roleId, members }));
  }
}

// The activity of organizations, newest first by id like the Postgres read.
export class InMemoryActivity implements OrganizationActivityRepository {
  readonly entries: ActivityEntry[] = [];

  async list(query: ActivityQuery): Promise<ActivityEntry[]> {
    return this.entries
      .filter(
        (entry) =>
          entry.organizationId === query.organizationId &&
          (query.categories === undefined || query.categories.includes(entry.category)) &&
          (query.before === undefined || entry.id < query.before),
      )
      .toSorted((a, b) => (a.id < b.id ? 1 : -1))
      .slice(0, query.limit);
  }
}

export class InMemoryOrganizationLogos implements OrganizationLogoStore {
  readonly rows = new Map<string, StoredLogo>();

  async replace(organizationId: string, logo: StoredLogo) {
    this.rows.set(organizationId, { ...logo });
  }

  async remove(organizationId: string) {
    this.rows.delete(organizationId);
  }

  async findPresented(logoId: string) {
    return [...this.rows.values()].find((logo) => logo.id === logoId) ?? null;
  }
}
