import { and, eq, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { TwoFactorRepository } from '../application/identity.types.js';
import type { TwoFactorEnrolment } from '../domain/identity.types.js';
import { authTwoFactors } from './identity.schema.js';
import type { AuthTwoFactorRow } from './identity.types.js';

function toEnrolment(row: AuthTwoFactorRow): TwoFactorEnrolment {
  return {
    accountId: row.userId,
    encryptedSecret: row.encryptedSecret,
    enabledAt: row.enabledAt,
    lastUsedStep: row.lastUsedStep,
    recoveryCodeHashes: row.recoveryCodeHashes,
  };
}

// Each change is one statement carrying its own condition: of two requests at once, one changes
// the row and the other is told it did not (#432).
export class PostgresTwoFactorRepository implements TwoFactorRepository {
  constructor(private readonly db: Database) {}

  async find(accountId: string): Promise<TwoFactorEnrolment | null> {
    const [row] = await this.db
      .select()
      .from(authTwoFactors)
      .where(eq(authTwoFactors.userId, accountId));
    return row ? toEnrolment(row) : null;
  }

  async savePending(accountId: string, encryptedSecret: string, now: Date): Promise<boolean> {
    const saved = await this.db
      .insert(authTwoFactors)
      .values({ userId: accountId, encryptedSecret, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: authTwoFactors.userId,
        set: { encryptedSecret, lastUsedStep: null, recoveryCodeHashes: [], updatedAt: now },
        // A setup that is on is never replaced.
        setWhere: isNull(authTwoFactors.enabledAt),
      })
      .returning({ userId: authTwoFactors.userId });
    return saved.length > 0;
  }

  async enable(
    accountId: string,
    usedStep: number,
    recoveryCodeHashes: string[],
    now: Date,
  ): Promise<boolean> {
    const enabled = await this.db
      .update(authTwoFactors)
      .set({ enabledAt: now, lastUsedStep: usedStep, recoveryCodeHashes, updatedAt: now })
      .where(and(eq(authTwoFactors.userId, accountId), isNull(authTwoFactors.enabledAt)))
      .returning({ userId: authTwoFactors.userId });
    return enabled.length > 0;
  }

  async acceptStep(accountId: string, step: number, now: Date): Promise<boolean> {
    const accepted = await this.db
      .update(authTwoFactors)
      .set({ lastUsedStep: step, updatedAt: now })
      .where(
        and(
          eq(authTwoFactors.userId, accountId),
          isNotNull(authTwoFactors.enabledAt),
          or(isNull(authTwoFactors.lastUsedStep), lt(authTwoFactors.lastUsedStep, step)),
        ),
      )
      .returning({ userId: authTwoFactors.userId });
    return accepted.length > 0;
  }

  async spendRecoveryCode(accountId: string, hash: string, now: Date): Promise<number | null> {
    const [spent] = await this.db
      .update(authTwoFactors)
      .set({
        recoveryCodeHashes: sql`array_remove(${authTwoFactors.recoveryCodeHashes}, ${hash})`,
        updatedAt: now,
      })
      .where(
        and(
          eq(authTwoFactors.userId, accountId),
          isNotNull(authTwoFactors.enabledAt),
          sql`${hash} = any(${authTwoFactors.recoveryCodeHashes})`,
        ),
      )
      .returning({ left: sql<number>`cardinality(${authTwoFactors.recoveryCodeHashes})::int` });
    return spent ? spent.left : null;
  }

  async replaceRecoveryCodes(accountId: string, hashes: string[], now: Date): Promise<boolean> {
    const replaced = await this.db
      .update(authTwoFactors)
      .set({ recoveryCodeHashes: hashes, updatedAt: now })
      .where(and(eq(authTwoFactors.userId, accountId), isNotNull(authTwoFactors.enabledAt)))
      .returning({ userId: authTwoFactors.userId });
    return replaced.length > 0;
  }

  async delete(accountId: string): Promise<TwoFactorEnrolment | null> {
    const [removed] = await this.db
      .delete(authTwoFactors)
      .where(eq(authTwoFactors.userId, accountId))
      .returning();
    return removed ? toEnrolment(removed) : null;
  }
}
