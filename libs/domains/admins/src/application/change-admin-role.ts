import type { Admin } from '../domain/admin.js';
import type { AdminRole } from '../domain/admins.types.js';
import { AdminLastOwnerError, AdminNotFoundError } from '../domain/errors.js';
import type { AdminRoster, Clock } from './admins.types.js';

// An owner changes an admin's role. The last owner is never demoted, whoever asks, whatever the
// concurrency. The new role applies to the admin's open sessions at their next request.
export class ChangeAdminRole {
  constructor(
    private readonly roster: AdminRoster,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: { id: string; role: AdminRole }): Promise<Admin> {
    return this.roster.locked(async (admins) => {
      const admin = await admins.findById(input.id);
      if (!admin) {
        throw new AdminNotFoundError();
      }
      if (admin.isOwner && input.role !== 'owner' && (await admins.countOwners()) <= 1) {
        throw new AdminLastOwnerError();
      }
      admin.changeRole(input.role, this.clock());
      await admins.save(admin);
      return admin;
    });
  }
}
