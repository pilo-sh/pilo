import { AdminKeyNotFoundError } from '../domain/errors.js';
import type { AdminKeyRepository, Clock } from './admins.types.js';

// Revokes one key of the application, whoever created it: immediate and irreversible. A key of
// another application is unknown here, like a key that does not exist.
export class RevokeAdminKey {
  constructor(
    private readonly adminKeys: AdminKeyRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { id: string }): Promise<void> {
    const adminKey = await this.adminKeys.findById(input.id);
    if (!adminKey) {
      throw new AdminKeyNotFoundError(input.id);
    }
    adminKey.revoke(this.clock());
    await this.adminKeys.update(adminKey);
  }
}
