import { and, eq, lt, lte, sql } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { TwoFactorChallengeRepository } from '../application/identity.types.js';
import type { TwoFactorChallenge } from '../domain/identity.types.js';
import { authTwoFactorChallenges } from './identity.schema.js';

// Sign-ins waiting for their second step (#432). A challenge is spent by deleting it: the request
// that deleted the row is the one that used it.
export class PostgresTwoFactorChallengeRepository implements TwoFactorChallengeRepository {
  constructor(private readonly db: Database) {}

  async create(challenge: TwoFactorChallenge, now: Date): Promise<void> {
    await this.db
      .delete(authTwoFactorChallenges)
      .where(
        and(
          eq(authTwoFactorChallenges.userId, challenge.accountId),
          lte(authTwoFactorChallenges.expiresAt, now),
        ),
      );
    await this.db.insert(authTwoFactorChallenges).values({
      tokenHash: challenge.tokenHash,
      userId: challenge.accountId,
      firstStep: challenge.firstStep,
      failures: challenge.failures,
      expiresAt: challenge.expiresAt,
      createdAt: now,
    });
  }

  async find(tokenHash: string): Promise<TwoFactorChallenge | null> {
    const [row] = await this.db
      .select()
      .from(authTwoFactorChallenges)
      .where(eq(authTwoFactorChallenges.tokenHash, tokenHash));
    return row
      ? {
          tokenHash: row.tokenHash,
          accountId: row.userId,
          firstStep: row.firstStep,
          failures: row.failures,
          expiresAt: row.expiresAt,
        }
      : null;
  }

  async spendTry(tokenHash: string, maxTries: number): Promise<number | null> {
    const [row] = await this.db
      .update(authTwoFactorChallenges)
      .set({ failures: sql`${authTwoFactorChallenges.failures} + 1` })
      .where(
        and(
          eq(authTwoFactorChallenges.tokenHash, tokenHash),
          lt(authTwoFactorChallenges.failures, maxTries),
        ),
      )
      .returning({ failures: authTwoFactorChallenges.failures });
    return row ? row.failures : null;
  }

  async consume(tokenHash: string): Promise<boolean> {
    const consumed = await this.db
      .delete(authTwoFactorChallenges)
      .where(eq(authTwoFactorChallenges.tokenHash, tokenHash))
      .returning({ tokenHash: authTwoFactorChallenges.tokenHash });
    return consumed.length > 0;
  }

  async deleteOf(accountId: string): Promise<void> {
    await this.db
      .delete(authTwoFactorChallenges)
      .where(eq(authTwoFactorChallenges.userId, accountId));
  }
}
