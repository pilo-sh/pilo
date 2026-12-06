// Constraint names: the repositories map unique violations to business outcomes through them.
export const EARLY_ACCESS_CONSTRAINTS = {
  uniqueEmail: 'early_access_requests_email_unique',
  // Counts the requests each referral code brought (admin list).
  referredByIndex: 'early_access_requests_referred_by_idx',
  uniqueReferralCode: 'early_access_requests_referral_code_unique',
  lowercaseEmailCheck: 'early_access_requests_email_lowercase_check',
  singleSettingsRowCheck: 'early_access_settings_single_row_check',
} as const;

// The instance's early access settings live in one row with this id.
export const EARLY_ACCESS_SETTINGS_ROW_ID = 1;
