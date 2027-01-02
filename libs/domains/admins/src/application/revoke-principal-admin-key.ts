import { AdminKeyNotFoundError } from '../domain/errors.js';
import type { AdminKeyRepository, ApplicationScope, Clock } from './admins.types.js';

// The operator revokes a key it made (ADR-030 § 3): immediate and irreversible. A key an admin
// created in the console is the application's own business: unknown here, like a key of another
// application or none.
export class RevokePrincipalAdminKey {
  constructor(
    private readonly adminKeys: AdminKeyRepository,
    private readonly scope: ApplicationScope,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: { applicationId: string; id: string }): Promise<void> {
    return this.scope.run(input.applicationId, async () => {
      const adminKey = await this.adminKeys.findById(input.id);
      if (!adminKey || adminKey.origin !== 'operator') {
        throw new AdminKeyNotFoundError(input.id);
      }
      adminKey.revoke(this.clock());
      await this.adminKeys.update(adminKey);
    });
  }
}
