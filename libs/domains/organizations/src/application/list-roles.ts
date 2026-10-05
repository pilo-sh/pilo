import type { RoleScope } from '../domain/organizations.types.js';
import type { Role } from '../domain/role.js';
import type { RoleRepository } from './organizations.types.js';

export class ListRoles {
  constructor(private readonly roles: RoleRepository) {}

  execute(input: { scope?: RoleScope } = {}): Promise<Role[]> {
    return this.roles.list(input.scope);
  }
}
