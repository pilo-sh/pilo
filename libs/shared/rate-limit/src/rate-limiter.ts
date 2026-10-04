// A rate limit is consumed by a use case before it performs a public, abusable action.
export interface RateLimitRule {
  // Stable name, part of the counter key: renaming a rule resets its counters.
  name: string;
  limit: number;
  windowSeconds: number;
}

export interface RateLimiter {
  // Counts one hit for `subject` (an IP address, an email address…) and throws
  // RateLimitExceededError when the rule's limit is exceeded within the current window.
  consume(rule: RateLimitRule, subject: string): Promise<void>;
}

export const RATE_LIMITER = Symbol('RATE_LIMITER');

export class RateLimitExceededError extends Error {
  constructor(
    readonly rule: string,
    readonly retryAfterSeconds: number,
  ) {
    super(`Rate limit "${rule}" exceeded`);
    this.name = 'RateLimitExceededError';
  }
}
