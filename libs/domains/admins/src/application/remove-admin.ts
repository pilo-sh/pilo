import {
  AdminLastOwnerError,
  AdminNotFoundError,
  ApplicationGroupedError,
} from '../domain/errors.js';
import type { AdminRoster, CurrentApplicationGrouping } from './admins.types.js';

// An owner removes an admin, and their sessions with them. The last owner is never removed.
// Never in a grouped application, whose roles are its group's alone (ADR-022 § 9).
export class RemoveAdmin {
  constructor(
    private readonly roster: AdminRoster,
    private readonly grouping?: CurrentApplicationGrouping,
  ) {}

  execute(id: string): Promise<void> {
    return this.roster.locked(async (admins) => {
      if (await this.grouping?.isGrouped()) {
        throw new ApplicationGroupedError();
      }
      const admin = await admins.findById(id);
      if (!admin) {
        throw new AdminNotFoundError();
      }
      if (admin.isOwner && (await admins.countOwners()) <= 1) {
        throw new AdminLastOwnerError();
      }
      await admins.remove(id);
    });
  }
}
