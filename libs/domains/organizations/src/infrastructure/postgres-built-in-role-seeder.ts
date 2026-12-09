import type { DatabaseTransaction } from '@pilo/database';
import { BUILT_IN_ROLE_IDS, BUILT_IN_ROLES } from '../domain/organizations.constants.js';
import { roles } from './organizations.schema.js';

// Gives a new application its own copy of the built-in roles, under the same ids, as the
// migration seeds them for the default application (#324). Runs in the transaction that creates
// the application, reached through a bridge: an application never exists without its roles.
export class PostgresBuiltInRoleSeeder {
  async seed(tx: DatabaseTransaction, applicationId: string, now: Date): Promise<void> {
    await tx.insert(roles).values(
      BUILT_IN_ROLES.map((role) => ({
        applicationId,
        id: BUILT_IN_ROLE_IDS[role.key],
        key: role.key,
        name: role.name,
        scope: role.scope,
        permissions: [...role.permissions],
        createdAt: now,
        updatedAt: now,
      })),
    );
  }
}
