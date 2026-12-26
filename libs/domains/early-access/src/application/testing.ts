import { type RateLimiter, type RateLimitRule, RateLimitExceededError } from '@pilo/rate-limit';
import { EarlyAccessProfile } from '../domain/early-access-profile.js';
import { EarlyAccessRequest } from '../domain/early-access-request.js';
import { EarlyAccessSettings } from '../domain/early-access-settings.js';
import type {
  EarlyAccessGranter,
  EarlyAccessInvitation,
  EarlyAccessInvitationNotifier,
  EarlyAccessProfileRepository,
  EarlyAccessRequestCriteria,
  EarlyAccessRequestRepository,
  EarlyAccessSettingsRepository,
  InsertResult,
} from './early-access.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).
export class InMemoryEarlyAccessRequests implements EarlyAccessRequestRepository {
  readonly rows = new Map<string, ReturnType<EarlyAccessRequest['toState']>>();
  // Simulates a concurrent insert for the same address committed just before ours.
  concurrentInsert?: EarlyAccessRequest;

  async findById(id: string) {
    const row = this.rows.get(id);
    return row ? EarlyAccessRequest.restore(row) : null;
  }

  async list(criteria: EarlyAccessRequestCriteria) {
    const rows = [...this.rows.values()];
    return rows
      .filter(
        (row) =>
          (criteria.status === undefined ||
            EarlyAccessRequest.restore(row).status === criteria.status) &&
          (criteria.profile === undefined || row.profile === criteria.profile) &&
          (criteria.before === undefined || row.id < criteria.before),
      )
      .toSorted((a, b) => (a.id < b.id ? 1 : -1))
      .slice(0, criteria.limit)
      .map((row) => ({
        request: EarlyAccessRequest.restore(row),
        referrals: rows.filter((other) => other.referredByCode === row.referralCode).length,
      }));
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

  async delete(id: string) {
    return this.rows.delete(id);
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

export class InMemoryEarlyAccessProfiles implements EarlyAccessProfileRepository {
  readonly rows = new Map<string, ReturnType<EarlyAccessProfile['toState']>>();

  constructor(codes: string[] = []) {
    for (const code of codes) {
      this.rows.set(code, { code, createdAt: new Date(0) });
    }
  }

  async exists(code: string) {
    return this.rows.has(code);
  }

  async list() {
    return [...this.rows.values()].map((row) => EarlyAccessProfile.restore(row));
  }

  async insert(profile: EarlyAccessProfile) {
    if (this.rows.has(profile.code)) {
      return false;
    }
    this.rows.set(profile.code, profile.toState());
    return true;
  }

  async delete(code: string) {
    return this.rows.delete(code);
  }
}

export class InMemoryEarlyAccessSettings implements EarlyAccessSettingsRepository {
  state = EarlyAccessSettings.initial().toState();

  constructor(referralUrlTemplate: string | null = null, signUpUrl: string | null = null) {
    this.state = { referralUrlTemplate, signUpUrl, updatedAt: null };
  }

  async get() {
    return EarlyAccessSettings.restore(this.state);
  }

  async save(settings: EarlyAccessSettings) {
    this.state = settings.toState();
  }
}

export class RecordingEarlyAccessGranter implements EarlyAccessGranter {
  readonly granted: string[] = [];

  async grantByEmail(email: string) {
    this.granted.push(email);
  }
}

export class RecordingInvitationNotifier implements EarlyAccessInvitationNotifier {
  readonly sent: EarlyAccessInvitation[] = [];

  async notifyInvited(invitation: EarlyAccessInvitation) {
    this.sent.push(invitation);
  }
}
