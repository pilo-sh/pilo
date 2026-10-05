import {
  OrganizationsInvalidError,
  OwnerRequiredError,
  RoleNotFoundError,
} from '../domain/errors.js';
import type { Role } from '../domain/role.js';
import type { RoleRepository } from './organizations.types.js';

// An organization role the caller may give: only owners give the owner role.
export async function assignableRole(
  roles: RoleRepository,
  roleId: string,
  caller: Role,
): Promise<Role> {
  const role = await roles.findById(roleId);
  if (!role) {
    throw new RoleNotFoundError();
  }
  if (role.scope !== 'organization') {
    throw new OrganizationsInvalidError('Members hold an organization role');
  }
  if (role.isOwner && !caller.isOwner) {
    throw new OwnerRequiredError();
  }
  return role;
}
