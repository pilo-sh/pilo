import type { Role } from '../domain/role.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  AccountDirectory,
  MembershipRepository,
  MemberView,
  OrganizationInput,
  RoleRepository,
} from './organizations.types.js';

// Every member can see who else is in the organization.
export class ListMembers {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly memberships: MembershipRepository,
    private readonly roles: RoleRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async execute(input: OrganizationInput): Promise<MemberView[]> {
    await this.access.member(input.sessionToken, input.organizationId);
    const memberships = await this.memberships.list(input.organizationId);
    const [roles, profiles] = await Promise.all([
      this.roles.list('organization'),
      this.accounts.profiles(memberships.map((membership) => membership.accountId)),
    ]);
    const rolesById = new Map<string, Role>(roles.map((role) => [role.id, role]));
    const profilesById = new Map(profiles.map((profile) => [profile.accountId, profile]));
    return memberships.flatMap((membership) => {
      const role = rolesById.get(membership.roleId);
      return role
        ? [{ membership, role, profile: profilesById.get(membership.accountId) ?? null }]
        : [];
    });
  }
}
