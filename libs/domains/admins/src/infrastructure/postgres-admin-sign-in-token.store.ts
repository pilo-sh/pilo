import { and, eq, gt, lte } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { AdminSignInTokenStore } from '../application/admins.types.js';
import { adminSignInTokens } from './admins.schema.js';

// One-time sign-in tokens an operator opens for a person (ADR-022 § 4), kept as their digest:
// consuming one deletes it, issuing one deletes the expired ones.
export class PostgresAdminSignInTokenStore implements AdminSignInTokenStore {
  constructor(private readonly db: Database) {}

  async issue(token: {
    tokenHash: string;
    adminId: string;
    now: Date;
    expiresAt: Date;
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(adminSignInTokens).where(lte(adminSignInTokens.expiresAt, token.now));
      await tx.insert(adminSignInTokens).values({
        tokenHash: token.tokenHash,
        adminId: token.adminId,
        createdAt: token.now,
        expiresAt: token.expiresAt,
      });
    });
  }

  async consume(tokenHash: string, now: Date): Promise<string | null> {
    const [row] = await this.db
      .delete(adminSignInTokens)
      .where(and(eq(adminSignInTokens.tokenHash, tokenHash), gt(adminSignInTokens.expiresAt, now)))
      .returning({ adminId: adminSignInTokens.adminId });
    return row?.adminId ?? null;
  }
}
