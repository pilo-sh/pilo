import { Membership } from '../domain/membership.js';
import { OrganizationSettings } from '../domain/organization-settings.js';
import { Organization } from '../domain/organization.js';
import { BUILT_IN_ROLE_IDS, BUILT_IN_ROLES } from '../domain/organizations.constants.js';
import type {
  MembershipState,
  OrganizationState,
  Person,
  RoleScope,
  RoleState,
} from '../domain/organizations.types.js';
import { Role } from '../domain/role.js';
import type {
  AccountDirectory,
  AccountProfile,
  LockedMemberships,
  MemberAccess,
  MembershipRepository,
  OrganizationRepository,
  OrganizationSettingsRepository,
  PersonResolver,
  RoleRepository,
  RoleWriteResult,
} from './organizations.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).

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
      .map((row) => Role.restore(row));
  }

  async findById(id: string) {
    const row = this.rows.get(id);
    return row ? Role.restore(row) : null;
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

  async list(organizationId: string) {
    return [...this.rows.values()]
      .filter((row) => row.organizationId === organizationId)
      .map((row) => Membership.restore(row));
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
      save: async (membership) => {
        this.rows.set(membership.id, membership.toState());
      },
      delete: async (id) => {
        if (inOrganization(id)) {
          this.rows.delete(id);
        }
      },
    });
  }
}

export class InMemoryOrganizations implements OrganizationRepository {
  readonly rows = new Map<string, OrganizationState>();
  readonly autoCreatedFor = new Set<string>();

  constructor(
    private readonly memberships: InMemoryMemberships,
    private readonly roles: InMemoryRoles,
  ) {}

  async listForAccount(accountId: string) {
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

  async create(organization: Organization, owner: Membership) {
    this.rows.set(organization.id, organization.toState());
    this.memberships.rows.set(owner.id, owner.toState());
  }

  async createAutomatically(organization: Organization, owner: Membership) {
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
  readonly people = new Map<string, Person & { email: string }>();

  add(token: string, person: Person): void {
    this.people.set(token, { ...person, email: `${person.accountId}@example.com` });
  }

  async resolve(sessionToken: string): Promise<Person | null> {
    const person = this.people.get(sessionToken);
    return person
      ? { accountId: person.accountId, firstName: person.firstName, hasAccess: person.hasAccess }
      : null;
  }

  async profiles(accountIds: string[]): Promise<AccountProfile[]> {
    return [...this.people.values()]
      .filter((person) => accountIds.includes(person.accountId))
      .map((person) => ({
        accountId: person.accountId,
        email: person.email,
        firstName: person.firstName,
        avatarUrl: null,
      }));
  }
}
