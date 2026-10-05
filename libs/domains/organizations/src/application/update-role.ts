import { RoleNameTakenError, RoleNotFoundError } from '../domain/errors.js';
import type { Role } from '../domain/role.js';
import type { Clock, RoleChanges, RoleRepository } from './organizations.types.js';

// Changes apply at once to every member holding the role.
export class UpdateRole {
  constructor(
    private readonly roles: RoleRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: RoleChanges & { roleId: string }): Promise<Role> {
    const role = await this.roles.findById(input.roleId);
    if (!role) {
      throw new RoleNotFoundError();
    }
    role.change({ name: input.name, permissions: input.permissions, now: this.clock() });
    if ((await this.roles.save(role)) === 'name_taken') {
      throw new RoleNameTakenError();
    }
    return role;
  }
}
