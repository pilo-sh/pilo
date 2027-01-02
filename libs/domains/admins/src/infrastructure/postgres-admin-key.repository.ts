import { and, desc, eq, isNull, lt, or } from 'drizzle-orm';
import {
  type Database,
  runInApplication,
  uniqueViolationConstraint,
  withTenantContext,
} from '@pilo/database';
import type { AdminKeyRepository, PresentedAdminKey } from '../application/admins.types.js';
import { AdminKey } from '../domain/admin-key.js';
import type { AdminKeyOrigin } from '../domain/admins.types.js';
import { AdminKeyGrantTakenError } from '../domain/errors.js';
import { ADMIN_CONSTRAINTS } from './admins.constants.js';
import { adminApiKeys } from './admins.schema.js';
import type { AdminKeyRow } from './admins.types.js';

// The application a key belongs to stays in persistence: the domain never sees it.
function toDomain({ applicationId: _applicationId, ...state }: AdminKeyRow): AdminKey {
  return AdminKey.restore(state);
}

// Every statement runs under row level security: the current application's keys (the
// admin_api_keys_application policy), and, for a presented secret, the one row whose hash it is
// (admin_api_keys_presented), read only.
export class PostgresAdminKeyRepository implements AdminKeyRepository {
  constructor(private readonly db: Database) {}

  async insert(adminKey: AdminKey): Promise<void> {
    const state = adminKey.toState();
    try {
      await this.db.insert(adminApiKeys).values(state);
    } catch (error) {
      if (
        state.grantId !== null &&
        uniqueViolationConstraint(error) === ADMIN_CONSTRAINTS.uniqueAdminKeyGrant
      ) {
        throw new AdminKeyGrantTakenError(state.grantId);
      }
      throw error;
    }
  }

  async findById(id: string): Promise<AdminKey | null> {
    const [row] = await this.db.select().from(adminApiKeys).where(eq(adminApiKeys.id, id));
    return row ? toDomain(row) : null;
  }

  async findByHash(hash: string): Promise<PresentedAdminKey | null> {
    const [row] = await withTenantContext(this.db, { tokenHash: hash }, (tx) =>
      tx.select().from(adminApiKeys).where(eq(adminApiKeys.hash, hash)),
    );
    return row ? { adminKey: toDomain(row), applicationId: row.applicationId } : null;
  }

  async list(): Promise<AdminKey[]> {
    const rows = await this.db
      .select()
      .from(adminApiKeys)
      .orderBy(desc(adminApiKeys.createdAt), desc(adminApiKeys.id));
    return rows.map(toDomain);
  }

  async listMadeBy(createdBy: string, origin: AdminKeyOrigin): Promise<AdminKey[]> {
    const rows = await this.db
      .select()
      .from(adminApiKeys)
      .where(and(eq(adminApiKeys.createdBy, createdBy), eq(adminApiKeys.origin, origin)))
      .orderBy(desc(adminApiKeys.createdAt), desc(adminApiKeys.id));
    return rows.map(toDomain);
  }

  // Only its revocation changes: a key's scopes, creator and expiry are fixed at creation.
  async update(adminKey: AdminKey): Promise<void> {
    const { id, revokedAt } = adminKey.toState();
    await this.db.update(adminApiKeys).set({ revokedAt }).where(eq(adminApiKeys.id, id));
  }

  async touchLastUsed(
    id: string,
    applicationId: string,
    now: Date,
    staleBefore: Date,
  ): Promise<void> {
    // Run inside the application's scope: the statement is sent before the scope ends.
    await runInApplication(applicationId, async () => {
      await this.db
        .update(adminApiKeys)
        .set({ lastUsedAt: now })
        .where(
          and(
            eq(adminApiKeys.id, id),
            or(isNull(adminApiKeys.lastUsedAt), lt(adminApiKeys.lastUsedAt, staleBefore)),
          ),
        );
    });
  }
}
