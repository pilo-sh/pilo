import type { Admin } from '../domain/admin.js';
import type { AdminRepository } from './admins.types.js';

// The instance's admins, oldest first.
export class ListAdmins {
  constructor(private readonly admins: AdminRepository) {}

  execute(): Promise<Admin[]> {
    return this.admins.list();
  }
}
