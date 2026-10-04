import { eq } from 'drizzle-orm';
import { type Database, uniqueViolationConstraint } from '@pilo-platform/database';
import type { EarlyAccessRequestRepository, InsertResult } from '../application/ports.js';
import { EarlyAccessRequest, type Profile } from '../domain/early-access-request.js';
import { earlyAccessRequests } from './early-access.schema.js';

type Row = typeof earlyAccessRequests.$inferSelect;

function toDomain(row: Row): EarlyAccessRequest {
  return EarlyAccessRequest.restore({
    id: row.id,
    email: row.email,
    // Guaranteed by the profile check constraint.
    profile: row.profile as Profile | null,
    locale: row.locale,
    referralCode: row.referralCode,
    referredByCode: row.referredByCode,
    idea: row.idea,
    blocker: row.blocker,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export class DrizzleEarlyAccessRequestRepository implements EarlyAccessRequestRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<EarlyAccessRequest | null> {
    const [row] = await this.db
      .select()
      .from(earlyAccessRequests)
      .where(eq(earlyAccessRequests.id, id));
    return row ? toDomain(row) : null;
  }

  async findByEmail(email: string): Promise<EarlyAccessRequest | null> {
    const [row] = await this.db
      .select()
      .from(earlyAccessRequests)
      .where(eq(earlyAccessRequests.email, email));
    return row ? toDomain(row) : null;
  }

  async insert(request: EarlyAccessRequest): Promise<InsertResult> {
    try {
      await this.db.insert(earlyAccessRequests).values(request.toState());
      return 'inserted';
    } catch (error) {
      switch (uniqueViolationConstraint(error)) {
        case 'early_access_requests_email_unique':
          return 'email_taken';
        case 'early_access_requests_referral_code_unique':
          return 'referral_code_taken';
        default:
          throw error;
      }
    }
  }

  async update(request: EarlyAccessRequest): Promise<void> {
    const { id, profile, locale, idea, blocker, updatedAt } = request.toState();
    await this.db
      .update(earlyAccessRequests)
      .set({ profile, locale, idea, blocker, updatedAt })
      .where(eq(earlyAccessRequests.id, id));
  }
}
