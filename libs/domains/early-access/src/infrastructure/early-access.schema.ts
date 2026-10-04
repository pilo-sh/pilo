import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { PROFILES } from '../domain/early-access.constants.js';
import { EARLY_ACCESS_CONSTRAINTS } from './early-access.constants.js';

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
    unique(EARLY_ACCESS_CONSTRAINTS.uniqueEmail).on(table.email),
    unique(EARLY_ACCESS_CONSTRAINTS.uniqueReferralCode).on(table.referralCode),
    check(
      EARLY_ACCESS_CONSTRAINTS.profileCheck,
      sql`${table.profile} in (${sql.raw(PROFILES.map((profile) => `'${profile}'`).join(', '))})`,
    ),
    check(
      EARLY_ACCESS_CONSTRAINTS.lowercaseEmailCheck,
      sql`${table.email} = lower(${table.email})`,
    ),
  ],
);
