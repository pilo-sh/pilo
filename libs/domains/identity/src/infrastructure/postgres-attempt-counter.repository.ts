import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { AttemptCounterRepository } from '../application/identity.types.js';
import { AttemptCounter } from '../domain/attempt-counter.js';
import type { AttemptPolicy, AttemptReservation } from '../domain/identity.types.js';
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

  // One upsert counts the attempt and, when it reaches the maximum, locks: PostgreSQL runs the
  // statements of requests sent together one after the other on the subject's row, each seeing
  // what the previous one wrote. A lock that is over starts the count again; a subject still
  // locked matches no row, and nothing is written.
  async reserve(policy: AttemptPolicy, subject: string, now: Date): Promise<AttemptReservation> {
    const lockedUntil = new Date(now.getTime() + policy.lockSeconds * 1000);
    const counted = sql`case
      when ${authenticationAttempts.lockedUntil} is not null then 1
      else ${authenticationAttempts.failures} + 1
    end`;
    const [row] = await this.db
      .insert(authenticationAttempts)
      .values({
        scope: policy.scope,
        subjectHash: hash(subject),
        failures: 1,
        lockedUntil: policy.maxFailures <= 1 ? lockedUntil : null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          authenticationAttempts.applicationId,
          authenticationAttempts.scope,
          authenticationAttempts.subjectHash,
        ],
        set: {
          failures: counted,
          lockedUntil: sql`case when ${counted} >= ${policy.maxFailures} then ${lockedUntil.toISOString()}::timestamptz else null end`,
          updatedAt: now,
        },
        setWhere: sql`${authenticationAttempts.lockedUntil} is null or ${authenticationAttempts.lockedUntil} <= ${now.toISOString()}::timestamptz`,
      })
      .returning({ failures: authenticationAttempts.failures });
    if (row) {
      return { allowed: true, failures: row.failures };
    }
    const lockedFor = (await this.find(policy.scope, subject))?.lockedFor(now);
    return { allowed: false, retryAfterSeconds: lockedFor ?? policy.lockSeconds };
  }
}
