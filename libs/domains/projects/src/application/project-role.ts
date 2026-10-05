import { RoleNotFoundError } from '../domain/errors.js';
import type { RoleGrant } from '../domain/projects.types.js';
import type { OrganizationDirectory } from './projects.types.js';

export async function projectRole(
  organizations: OrganizationDirectory,
  roleId: string,
): Promise<RoleGrant> {
  const role = (await organizations.projectRoles()).find((candidate) => candidate.id === roleId);
  if (!role) {
    throw new RoleNotFoundError();
  }
  return role;
}
