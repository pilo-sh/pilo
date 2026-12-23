import type { Admin } from '../domain/admin.js';
import type { AdminRole } from '../domain/admins.types.js';
import {
  AdminLastOwnerError,
  AdminNotFoundError,
  ApplicationGroupedError,
} from '../domain/errors.js';
import type { AdminRoster, Clock, CurrentApplicationGrouping } from './admins.types.js';

// An owner changes an admin's role. The last owner is never demoted, whoever asks, whatever the
// concurrency. The new role applies to the admin's open sessions at their next request. Never in
// a grouped application, whose roles are its group's alone (ADR-022 § 9).
export class ChangeAdminRole {
  constructor(
    private readonly roster: AdminRoster,
    private readonly clock: Clock = () => new Date(),
    private readonly grouping?: CurrentApplicationGrouping,
  ) {}

  execute(input: { id: string; role: AdminRole }): Promise<Admin> {
    return this.roster.locked(async (admins) => {
      if (await this.grouping?.isGrouped()) {
        throw new ApplicationGroupedError();
      }
      const admin = await admins.findById(input.id);
      if (!admin) {
        throw new AdminNotFoundError();
      }
      if (admin.isOwner && input.role !== 'owner' && (await admins.countOwners()) <= 1) {
        throw new AdminLastOwnerError();
      }
      admin.changeRole(input.role, this.clock());
      await admins.saveRole(admin);
      return admin;
    });
  }
}
