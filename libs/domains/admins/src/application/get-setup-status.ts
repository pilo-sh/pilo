import type { AdminFirstRun, AdminRepository } from './admins.types.js';

// Whether the console products the first-run setup: only while the instance has no admin, and
// never on an instance run through the operator API (ADR-022 § 5).
export class GetSetupStatus {
  constructor(
    private readonly admins: AdminRepository,
    private readonly firstRun: AdminFirstRun = { closed: false },
  ) {}

  async execute(): Promise<{ required: boolean }> {
    return { required: !this.firstRun.closed && !(await this.admins.hasAny()) };
  }
}
