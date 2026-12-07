import { eq, isNotNull, sql } from 'drizzle-orm';
import type { Database, DatabaseTransaction } from '@pilo/database';
import type { AdminSetupStore } from '../application/admins.types.js';
import type { Admin } from '../domain/admin.js';
import { toAdminRow, toMembershipRow } from './admin-rows.js';
import { ADMIN_SETUP_LOCK } from './admins.constants.js';
import { adminMemberships, admins, adminSetupTokens } from './admins.schema.js';

// The first run, serialized by an advisory lock: two replicas or two browsers never create two
// owners, and a token is never issued after the owner exists.
export class PostgresAdminSetupStore implements AdminSetupStore {
  constructor(private readonly db: Database) {}

  issueToken(tokenHash: string, now: Date): Promise<boolean> {
    return this.underLock(async (tx) => {
      if (await this.hasAdmin(tx)) {
        await tx.delete(adminSetupTokens);
        return false;
      }
      // Every replica records the configured token (#318): once is enough.
      await tx.insert(adminSetupTokens).values({ tokenHash, createdAt: now }).onConflictDoNothing();
      return true;
    });
  }

  createOwner(tokenHash: string, owner: Admin): Promise<boolean> {
    return this.underLock(async (tx) => {
      if (await this.hasAdmin(tx)) {
        return false;
      }
      const spent = await tx
        .delete(adminSetupTokens)
        .where(eq(adminSetupTokens.tokenHash, tokenHash))
        .returning({ tokenHash: adminSetupTokens.tokenHash });
      if (spent.length === 0) {
        return false;
      }
      await tx.delete(adminSetupTokens);
      await tx.insert(admins).values(toAdminRow(owner));
      // The owner of the current application: the default one on a first run (#326).
      await tx.insert(adminMemberships).values(toMembershipRow(owner));
      return true;
    });
  }

  private underLock<T>(work: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ADMIN_SETUP_LOCK}))`);
      return work(tx);
    });
  }

  // An admin of the instance itself, with a password: admins the cloud operator manages (#325)
  // never end the first run.
  private async hasAdmin(tx: DatabaseTransaction): Promise<boolean> {
    return (
      (
        await tx
          .select({ id: admins.id })
          .from(admins)
          .where(isNotNull(admins.passwordHash))
          .limit(1)
      ).length > 0
    );
  }
}
