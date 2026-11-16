import { AdminLastOwnerError, AdminNotFoundError } from '../domain/errors.js';
import type { AdminRoster } from './admins.types.js';

// An owner removes an admin, and their sessions with them. The last owner is never removed.
export class RemoveAdmin {
  constructor(private readonly roster: AdminRoster) {}

  execute(id: string): Promise<void> {
    return this.roster.locked(async (admins) => {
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
