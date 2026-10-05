import type { Membership } from '../domain/membership.js';
import type { OrganizationSettings } from '../domain/organization-settings.js';
import type { Organization } from '../domain/organization.js';
import type { Permission, Person, RoleScope } from '../domain/organizations.types.js';
import type { Role } from '../domain/role.js';

// Ports implemented by the infrastructure layer.

// An account's place in an organization.
export interface MemberAccess {
  organization: Organization;
  membership: Membership;
  role: Role;
}

export interface OrganizationRepository {
  // Organizations (not deleted) the account belongs to, oldest first.
  listForAccount(accountId: string): Promise<MemberAccess[]>;
  // null when the account is not a member or the organization is deleted.
  findAccess(organizationId: string, accountId: string): Promise<MemberAccess | null>;
  // Creates the organization and its first owner atomically.
  create(organization: Organization, owner: Membership): Promise<void>;
  // Same, at most once per account: false when one was already created automatically.
  createAutomatically(organization: Organization, owner: Membership): Promise<boolean>;
  save(organization: Organization): Promise<void>;
}

// Memberships of one organization, locked for the duration of a change so that concurrent
// changes cannot leave it without an owner.
export interface LockedMemberships {
  findById(membershipId: string): Promise<Membership | null>;
  countWithRole(roleId: string): Promise<number>;
  save(membership: Membership): Promise<void>;
  delete(membershipId: string): Promise<void>;
}

export interface MembershipRepository {
  list(organizationId: string): Promise<Membership[]>;
  change<T>(organizationId: string, work: (members: LockedMemberships) => Promise<T>): Promise<T>;
}

export type RoleWriteResult = 'saved' | 'name_taken';

export interface RoleRepository {
  list(scope?: RoleScope): Promise<Role[]>;
  findById(id: string): Promise<Role | null>;
  insert(role: Role): Promise<RoleWriteResult>;
  save(role: Role): Promise<RoleWriteResult>;
  // 'in_use' while memberships still hold the role.
  delete(id: string): Promise<'deleted' | 'in_use'>;
}

export interface OrganizationSettingsRepository {
  get(): Promise<OrganizationSettings>;
  save(settings: OrganizationSettings): Promise<void>;
}

// Resolves the person behind a session token; null when the session is invalid.
export interface PersonResolver {
  resolve(sessionToken: string): Promise<Person | null>;
}

export interface AccountProfile {
  accountId: string;
  email: string;
  firstName: string;
  avatarUrl: string | null;
}

export interface AccountDirectory {
  profiles(accountIds: string[]): Promise<AccountProfile[]>;
}

export type Clock = () => Date;

// Use case inputs and results.

export interface SessionInput {
  sessionToken: string;
}

export interface OrganizationInput extends SessionInput {
  organizationId: string;
}

export interface MembershipInput extends OrganizationInput {
  membershipId: string;
}

export interface MemberView {
  membership: Membership;
  role: Role;
  // null when the account no longer exists.
  profile: AccountProfile | null;
}

export interface RoleInput {
  name: string;
  scope: RoleScope;
  permissions: Permission[];
}

export interface RoleChanges {
  name?: string;
  permissions?: Permission[];
}

export interface PermissionCatalog {
  organization: readonly Permission[];
  project: readonly Permission[];
}
