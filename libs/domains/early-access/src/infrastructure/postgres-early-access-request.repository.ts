import { and, desc, eq, getTableName, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { type Database, uniqueViolationConstraint } from '@pilo/database';
import type {
  EarlyAccessRequestCriteria,
  EarlyAccessRequestListing,
  EarlyAccessRequestRepository,
  InsertResult,
} from '../application/early-access.types.js';
import { EarlyAccessRequest } from '../domain/early-access-request.js';
import { EARLY_ACCESS_CONSTRAINTS } from './early-access.constants.js';
import { earlyAccessRequests } from './early-access.schema.js';
import type { EarlyAccessRequestRow } from './early-access.types.js';

function toDomain(row: EarlyAccessRequestRow): EarlyAccessRequest {
  return EarlyAccessRequest.restore({
    id: row.id,
    email: row.email,
    profile: row.profile,
    locale: row.locale,
    referralCode: row.referralCode,
    referredByCode: row.referredByCode,
    idea: row.idea,
    blocker: row.blocker,
    invitedAt: row.invitedAt,
    declinedAt: row.declinedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export class PostgresEarlyAccessRequestRepository implements EarlyAccessRequestRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<EarlyAccessRequest | null> {
    const [row] = await this.db
      .select()
      .from(earlyAccessRequests)
      .where(eq(earlyAccessRequests.id, id));
    return row ? toDomain(row) : null;
  }

  async list(criteria: EarlyAccessRequestCriteria): Promise<EarlyAccessRequestListing[]> {
    const statusFilter =
      criteria.status === undefined
        ? undefined
        : criteria.status === 'invited'
          ? isNotNull(earlyAccessRequests.invitedAt)
          : and(
              isNull(earlyAccessRequests.invitedAt),
              criteria.status === 'declined'
                ? isNotNull(earlyAccessRequests.declinedAt)
                : isNull(earlyAccessRequests.declinedAt),
            );
    // Qualified by hand: drizzle leaves selected columns unqualified, which the subquery's own
    // table would capture.
    const outerReferralCode = sql.raw(
      `"${getTableName(earlyAccessRequests)}"."${earlyAccessRequests.referralCode.name}"`,
    );
    const rows = await this.db
      .select({
        request: earlyAccessRequests,
        referrals:
          sql<number>`(select count(*) from ${earlyAccessRequests} as referred where referred.referred_by_code = ${outerReferralCode})`.mapWith(
            Number,
          ),
      })
      .from(earlyAccessRequests)
      .where(
        and(
          statusFilter,
          criteria.profile === undefined
            ? undefined
            : eq(earlyAccessRequests.profile, criteria.profile),
          criteria.before === undefined ? undefined : lt(earlyAccessRequests.id, criteria.before),
        ),
      )
      .orderBy(desc(earlyAccessRequests.id))
      .limit(criteria.limit);
    return rows.map((row) => ({ request: toDomain(row.request), referrals: row.referrals }));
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
        case EARLY_ACCESS_CONSTRAINTS.uniqueEmail:
          return 'email_taken';
        case EARLY_ACCESS_CONSTRAINTS.uniqueReferralCode:
          return 'referral_code_taken';
        default:
          throw error;
      }
    }
  }

  async update(request: EarlyAccessRequest): Promise<void> {
    const { id, profile, locale, idea, blocker, invitedAt, declinedAt, updatedAt } =
      request.toState();
    await this.db
      .update(earlyAccessRequests)
      .set({ profile, locale, idea, blocker, invitedAt, declinedAt, updatedAt })
      .where(eq(earlyAccessRequests.id, id));
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(earlyAccessRequests)
      .where(eq(earlyAccessRequests.id, id))
      .returning({ id: earlyAccessRequests.id });
    return deleted.length > 0;
  }
}
