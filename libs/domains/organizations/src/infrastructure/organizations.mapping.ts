import { Membership } from '../domain/membership.js';
import { Organization } from '../domain/organization.js';
import type { BuiltInRoleKey } from '../domain/organizations.types.js';
import { Role } from '../domain/role.js';
import type { RoleScope } from '../domain/organizations.types.js';
import type { MembershipRow, OrganizationRow, RoleRow } from './organizations.types.js';

export function toOrganization(row: OrganizationRow): Organization {
  return Organization.restore(row);
}

export function toMembership(row: MembershipRow): Membership {
  return Membership.restore(row);
}

export function toRole(row: RoleRow): Role {
  return Role.restore({
    ...row,
    key: row.key as BuiltInRoleKey | null,
    scope: row.scope as RoleScope,
  });
}
