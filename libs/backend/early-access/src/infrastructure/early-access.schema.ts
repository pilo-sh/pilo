import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core';

// Private to the early-access domain. Not tenant-owned: requests come from visitors without an
// account or organization, so no organization_id / RLS policy applies.
export const earlyAccessRequests = pgTable(
  'early_access_requests',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    profile: text('profile'),
    locale: text('locale').notNull(),
    referralCode: text('referral_code').notNull(),
    referredByCode: text('referred_by_code'),
    idea: text('idea'),
    blocker: text('blocker'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique('early_access_requests_email_unique').on(table.email),
    unique('early_access_requests_referral_code_unique').on(table.referralCode),
    check(
      'early_access_requests_profile_check',
      sql`${table.profile} in ('FREELANCE', 'STARTUP', 'SMB', 'AGENCY', 'CURIOUS')`,
    ),
    check(
      'early_access_requests_email_lowercase_check',
      sql`${table.email} = lower(${table.email})`,
    ),
  ],
);
