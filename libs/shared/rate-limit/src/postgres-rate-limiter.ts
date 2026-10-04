import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import { rateLimitCounters as counters } from './rate-limit.schema.js';
import { MIN_RETRY_AFTER_SECONDS, SUBJECT_HASH_ALGORITHM } from './rate-limit.constants.js';
import { RateLimitExceededError } from './rate-limit.errors.js';
import type { RateLimiter, RateLimitRule } from './rate-limit.types.js';

// Fixed-window counters in PostgreSQL: shared by every API replica without new infrastructure
// (docs/STACK.md). A single atomic upsert per hit, timed by the database clock.
export class PostgresRateLimiter implements RateLimiter {
  constructor(private readonly db: Database) {}

  async consume(rule: RateLimitRule, subject: string): Promise<void> {
    const key = `${rule.name}:${createHash(SUBJECT_HASH_ALGORITHM).update(subject).digest('hex')}`;
    const window = sql`make_interval(secs => ${rule.windowSeconds})`;
    const windowIsOpen = sql`${counters.windowStartedAt} > now() - ${window}`;

    const [counter] = await this.db
      .insert(counters)
      .values({ key, windowStartedAt: sql`now()`, hits: 1 })
      .onConflictDoUpdate({
        target: counters.key,
        // Both expressions read the row as it was before the update.
        set: {
          hits: sql`case when ${windowIsOpen} then ${counters.hits} + 1 else 1 end`,
          windowStartedAt: sql`case when ${windowIsOpen} then ${counters.windowStartedAt} else now() end`,
        },
      })
      .returning({
        hits: counters.hits,
        retryAfterSeconds: sql<number>`ceil(extract(epoch from (${counters.windowStartedAt} + ${window} - now())))::int`,
      });

    if (counter && counter.hits > rule.limit) {
      throw new RateLimitExceededError(
        rule.name,
        Math.max(MIN_RETRY_AFTER_SECONDS, counter.retryAfterSeconds),
      );
    }
  }
}
