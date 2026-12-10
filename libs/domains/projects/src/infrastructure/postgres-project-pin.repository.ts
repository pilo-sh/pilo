import { and, eq } from 'drizzle-orm';
import { type Database, withTenantContext } from '@pilo/database';
import type { ProjectPinRepository } from '../application/projects.types.js';
import { projectPins } from './projects.schema.js';

export class PostgresProjectPinRepository implements ProjectPinRepository {
  constructor(private readonly db: Database) {}

  async pin(accountId: string, projectId: string, now: Date): Promise<void> {
    await withTenantContext(this.db, { accountId }, (tx) =>
      tx.insert(projectPins).values({ accountId, projectId, createdAt: now }).onConflictDoNothing(),
    );
  }

  async unpin(accountId: string, projectId: string): Promise<void> {
    await withTenantContext(this.db, { accountId }, (tx) =>
      tx
        .delete(projectPins)
        .where(and(eq(projectPins.accountId, accountId), eq(projectPins.projectId, projectId))),
    );
  }

  async unpinAll(accountId: string): Promise<void> {
    await withTenantContext(this.db, { accountId }, (tx) =>
      tx.delete(projectPins).where(eq(projectPins.accountId, accountId)),
    );
  }
}
