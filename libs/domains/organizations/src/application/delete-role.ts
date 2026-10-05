import { RoleInUseError, RoleNotFoundError } from '../domain/errors.js';
import type { RoleRepository } from './organizations.types.js';

export class DeleteRole {
  constructor(private readonly roles: RoleRepository) {}

  async execute(input: { roleId: string }): Promise<void> {
    const role = await this.roles.findById(input.roleId);
    if (!role) {
      throw new RoleNotFoundError();
    }
    role.assertDeletable();
    if ((await this.roles.delete(role.id)) === 'in_use') {
      throw new RoleInUseError();
    }
  }
}
