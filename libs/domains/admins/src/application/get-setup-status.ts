import type { AdminRepository } from './admins.types.js';

// Whether the console products the first-run setup: only while the instance has no admin.
export class GetSetupStatus {
  constructor(private readonly admins: AdminRepository) {}

  async execute(): Promise<{ required: boolean }> {
    return { required: !(await this.admins.hasAny()) };
  }
}
