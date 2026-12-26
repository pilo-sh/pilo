import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  index,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import {
  EARLY_ACCESS_CONSTRAINTS,
  EARLY_ACCESS_SETTINGS_ROW_ID,
} from './early-access.constants.js';

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

// Private to the early-access domain. Not tenant-owned: requests come from visitors without an
// account or organization, so no organization_id / RLS policy applies.
export const earlyAccessRequests = pgTable(
  'early_access_requests',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    email: text('email').notNull(),
    // Code of the profile whitelist at request time; kept if the profile is removed later.
    profile: text('profile'),
    locale: text('locale').notNull(),
    referralCode: text('referral_code').notNull(),
    referredByCode: text('referred_by_code'),
    idea: text('idea'),
    blocker: text('blocker'),
    invitedAt: timestamp('invited_at', { withTimezone: true }),
    declinedAt: timestamp('declined_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(EARLY_ACCESS_CONSTRAINTS.uniqueEmail).on(table.applicationId, table.email),
    unique(EARLY_ACCESS_CONSTRAINTS.uniqueReferralCode).on(table.applicationId, table.referralCode),
    index(EARLY_ACCESS_CONSTRAINTS.referredByIndex).on(table.referredByCode),
    check(
      EARLY_ACCESS_CONSTRAINTS.lowercaseEmailCheck,
      sql`${table.email} = lower(${table.email})`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('early_access_requests_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The instance's profile whitelist, managed through the admin API.
export const earlyAccessProfiles = pgTable(
  'early_access_profiles',
  {
    code: text('code').notNull(),
    applicationId: applicationId(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // Within each application (#324).
    primaryKey({ name: 'early_access_profiles_pk', columns: [table.applicationId, table.code] }),
    // The rows of the current application only (#324).
    pgPolicy('early_access_profiles_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The instance's early access settings: a single row.
export const earlyAccessSettings = pgTable(
  'early_access_settings',
  {
    id: smallint('id').notNull().default(EARLY_ACCESS_SETTINGS_ROW_ID),
    applicationId: applicationId(),
    referralUrlTemplate: text('referral_url_template'),
    signUpUrl: text('sign_up_url'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One row per application (#324).
    primaryKey({ name: 'early_access_settings_pk', columns: [table.applicationId, table.id] }),
    check(
      EARLY_ACCESS_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(EARLY_ACCESS_SETTINGS_ROW_ID))}`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('early_access_settings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);
