import { generateId } from '@pilo-platform/ids';
import { RoleNameTakenError } from '../domain/errors.js';
import { ROLE_ID_PREFIX } from '../domain/organizations.constants.js';
import { Role } from '../domain/role.js';
import type { Clock, RoleInput, RoleRepository } from './organizations.types.js';

export class CreateRole {
  constructor(
    private readonly roles: RoleRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: RoleInput): Promise<Role> {
    const role = Role.define({ id: generateId(ROLE_ID_PREFIX), ...input, now: this.clock() });
    if ((await this.roles.insert(role)) === 'name_taken') {
      throw new RoleNameTakenError();
    }
    return role;
  }
}
