import { and, eq, gt } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { AdminSignInTokenStore } from '../application/admins.types.js';
import { adminSignInTokens } from './admins.schema.js';

// One-time sign-in tokens, written by cloud.open_session (#325): consuming one deletes it.
export class PostgresAdminSignInTokenStore implements AdminSignInTokenStore {
  constructor(private readonly db: Database) {}

  async consume(tokenHash: string, now: Date): Promise<string | null> {
    const [row] = await this.db
      .delete(adminSignInTokens)
      .where(and(eq(adminSignInTokens.tokenHash, tokenHash), gt(adminSignInTokens.expiresAt, now)))
      .returning({ adminId: adminSignInTokens.adminId });
    return row?.adminId ?? null;
  }
}
