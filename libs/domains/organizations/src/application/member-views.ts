import type { Membership } from '../domain/membership.js';
import type { Role } from '../domain/role.js';
import type { AccountDirectory, MemberView, RoleRepository } from './organizations.types.js';

// Memberships with their role and the profile of their account (null when it no longer exists).
export async function describeMembers(
  memberships: Membership[],
  roles: RoleRepository,
  accounts: AccountDirectory,
): Promise<MemberView[]> {
  const [organizationRoles, profiles] = await Promise.all([
    roles.list('organization'),
    accounts.profiles(memberships.map((membership) => membership.accountId)),
  ]);
  const rolesById = new Map<string, Role>(organizationRoles.map((role) => [role.id, role]));
  const profilesById = new Map(profiles.map((profile) => [profile.accountId, profile]));
  return memberships.flatMap((membership) => {
    const role = rolesById.get(membership.roleId);
    return role
      ? [{ membership, role, profile: profilesById.get(membership.accountId) ?? null }]
      : [];
  });
}
