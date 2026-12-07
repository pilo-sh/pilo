import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { AttemptCounterRepository } from '../application/identity.types.js';
import { AttemptCounter } from '../domain/attempt-counter.js';
import { ATTEMPT_SUBJECT_HASH_ALGORITHM } from './identity.constants.js';
import { authenticationAttempts } from './identity.schema.js';

// Subjects (email addresses) are stored hashed.
function hash(subject: string): string {
  return createHash(ATTEMPT_SUBJECT_HASH_ALGORITHM).update(subject).digest('hex');
}

export class PostgresAttemptCounterRepository implements AttemptCounterRepository {
  constructor(private readonly db: Database) {}

  async find(scope: string, subject: string): Promise<AttemptCounter | null> {
    const [row] = await this.db
      .select()
      .from(authenticationAttempts)
      .where(
        and(
          eq(authenticationAttempts.scope, scope),
          eq(authenticationAttempts.subjectHash, hash(subject)),
        ),
      );
    return row
      ? AttemptCounter.restore({
          scope,
          subject,
          failures: row.failures,
          lockedUntil: row.lockedUntil,
        })
      : null;
  }

  async save(counter: AttemptCounter): Promise<void> {
    const { scope, subject, failures, lockedUntil } = counter.toState();
    const values = { failures, lockedUntil, updatedAt: new Date() };
    await this.db
      .insert(authenticationAttempts)
      .values({ scope, subjectHash: hash(subject), ...values })
      .onConflictDoUpdate({
        target: [
          authenticationAttempts.applicationId,
          authenticationAttempts.scope,
          authenticationAttempts.subjectHash,
        ],
        set: values,
      });
  }
}
