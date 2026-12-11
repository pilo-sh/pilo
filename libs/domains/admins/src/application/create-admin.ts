import { generateId } from '@pilo/ids';
import { Admin, assertAdminPassword } from '../domain/admin.js';
import { ADMIN_ID_PREFIX } from '../domain/admins.constants.js';
import { AdminEmailTakenError, ApplicationGroupedError } from '../domain/errors.js';
import type {
  AdminRepository,
  Clock,
  CreateAdminInput,
  CurrentApplicationGrouping,
  PasswordHasher,
} from './admins.types.js';

// An owner adds an admin with an initial password, given to them out of band; they change it
// once signed in. Never in a grouped application, whose roles are its group's alone (ADR-022 § 9).
export class CreateAdmin {
  constructor(
    private readonly admins: AdminRepository,
    private readonly passwords: PasswordHasher,
    private readonly clock: Clock = () => new Date(),
    private readonly grouping?: CurrentApplicationGrouping,
  ) {}

  async execute(input: CreateAdminInput): Promise<Admin> {
    if (await this.grouping?.isGrouped()) {
      throw new ApplicationGroupedError();
    }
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
