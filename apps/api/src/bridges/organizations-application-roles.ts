import type { ApplicationRoleSeeder } from '@pilo/admins';
import type { DatabaseTransaction } from '@pilo/database';
import type { PostgresBuiltInRoleSeeder } from '@pilo/organizations';

// A new application receives its own copy of the built-in roles from the organizations domain,
// which owns them, in the admins domain's own transaction: the application and its roles are
// created together or not at all (ADR-022 § 5).
export class OrganizationsApplicationRoles implements ApplicationRoleSeeder {
  constructor(private readonly roles: PostgresBuiltInRoleSeeder) {}

  seed(tx: DatabaseTransaction, applicationId: string, now: Date): Promise<void> {
    return this.roles.seed(tx, applicationId, now);
  }
}
