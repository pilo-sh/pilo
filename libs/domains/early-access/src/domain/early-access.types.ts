import type { EARLY_ACCESS_REQUEST_STATUSES } from './early-access.constants.js';

// A code of the instance's profile whitelist.
export type Profile = string;

export type EarlyAccessRequestStatus = (typeof EARLY_ACCESS_REQUEST_STATUSES)[number];

export interface EarlyAccessRequestState {
  id: string;
  email: string;
  profile: Profile | null;
  locale: string;
  referralCode: string;
  referredByCode: string | null;
  idea: string | null;
  blocker: string | null;
  // When an admin let the address in; null while it waits.
  invitedAt: Date | null;
  // When an admin turned it down (#522); null otherwise, and again once invited.
  declinedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubmitEarlyAccessRequest {
  id: string;
  email: string;
  profile?: Profile;
  locale: string;
  referralCode: string;
  referredByCode?: string;
  now: Date;
}

export interface ResubmitEarlyAccessRequest {
  profile?: Profile;
  locale: string;
  now: Date;
}

export interface DescribeProject {
  idea?: string;
  blocker?: string;
  now: Date;
}

export interface EarlyAccessProfileState {
  code: Profile;
  createdAt: Date;
}

export interface EarlyAccessSettingsState {
  referralUrlTemplate: string | null;
  signUpUrl: string | null;
  updatedAt: Date | null;
}
