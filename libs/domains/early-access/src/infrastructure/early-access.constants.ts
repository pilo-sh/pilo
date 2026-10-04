// Constraint names: the repository maps unique violations to business outcomes through them.
export const EARLY_ACCESS_CONSTRAINTS = {
  uniqueEmail: 'early_access_requests_email_unique',
  uniqueReferralCode: 'early_access_requests_referral_code_unique',
  profileCheck: 'early_access_requests_profile_check',
  lowercaseEmailCheck: 'early_access_requests_email_lowercase_check',
} as const;
