import type { AdminApplication, AdminApplicationDirectory } from './admins.types.js';

// The applications the signed-in person administers, with their role in each (#326): only their
// own, and always a list, the single default application on a self-hosted instance.
export class ListOwnApplications {
  constructor(private readonly directory: AdminApplicationDirectory) {}

  execute(adminId: string): Promise<AdminApplication[]> {
    return this.directory.listFor(adminId);
  }
}
