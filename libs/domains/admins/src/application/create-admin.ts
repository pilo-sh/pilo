import { generateId } from '@pilo-platform/ids';
import { Admin, assertAdminPassword } from '../domain/admin.js';
import { ADMIN_ID_PREFIX } from '../domain/admins.constants.js';
import { AdminEmailTakenError } from '../domain/errors.js';
import type { AdminRepository, Clock, CreateAdminInput, PasswordHasher } from './admins.types.js';

// An owner adds an admin with an initial password, given to them out of band; they change it
// once signed in.
export class CreateAdmin {
  constructor(
    private readonly admins: AdminRepository,
    private readonly passwords: PasswordHasher,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CreateAdminInput): Promise<Admin> {
    assertAdminPassword(input.password);
    const admin = Admin.create({
      id: generateId(ADMIN_ID_PREFIX),
      email: input.email,
      name: input.name,
      role: input.role,
      passwordHash: await this.passwords.hash(input.password),
      now: this.clock(),
    });
    if (!(await this.admins.insert(admin))) {
      throw new AdminEmailTakenError();
    }
    return admin;
  }
}
