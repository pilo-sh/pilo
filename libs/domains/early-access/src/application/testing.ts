import {
  type RateLimiter,
  type RateLimitRule,
  RateLimitExceededError,
} from '@pilo-platform/rate-limit';
import { EarlyAccessRequest } from '../domain/early-access-request.js';
import type { EarlyAccessRequestRepository, InsertResult } from './early-access.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).
export class InMemoryEarlyAccessRequests implements EarlyAccessRequestRepository {
  readonly rows = new Map<string, ReturnType<EarlyAccessRequest['toState']>>();
  // Simulates a concurrent insert for the same address committed just before ours.
  concurrentInsert?: EarlyAccessRequest;

  async findById(id: string) {
    const row = this.rows.get(id);
    return row ? EarlyAccessRequest.restore(row) : null;
  }

  async findByEmail(email: string) {
    const row = [...this.rows.values()].find((candidate) => candidate.email === email);
    return row ? EarlyAccessRequest.restore(row) : null;
  }

  async insert(request: EarlyAccessRequest): Promise<InsertResult> {
    if (this.concurrentInsert) {
      this.rows.set(this.concurrentInsert.id, this.concurrentInsert.toState());
      this.concurrentInsert = undefined;
    }
    const state = request.toState();
    const rows = [...this.rows.values()];
    if (rows.some((row) => row.email === state.email)) {
      return 'email_taken';
    }
    if (rows.some((row) => row.referralCode === state.referralCode)) {
      return 'referral_code_taken';
    }
    this.rows.set(state.id, state);
    return 'inserted';
  }

  async update(request: EarlyAccessRequest) {
    this.rows.set(request.id, request.toState());
  }
}

export class CountingRateLimiter implements RateLimiter {
  readonly hits = new Map<string, number>();

  constructor(private readonly overrides: Record<string, number> = {}) {}

  async consume(rule: RateLimitRule, subject: string) {
    const key = `${rule.name}:${subject}`;
    const hits = (this.hits.get(key) ?? 0) + 1;
    this.hits.set(key, hits);
    if (hits > (this.overrides[rule.name] ?? rule.limit)) {
      throw new RateLimitExceededError(rule.name, 60);
    }
  }
}
