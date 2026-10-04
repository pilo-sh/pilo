import type { PROFILES } from './early-access.constants.js';

export type Profile = (typeof PROFILES)[number];

export interface EarlyAccessRequestState {
  id: string;
  email: string;
  profile: Profile | null;
  locale: string;
  referralCode: string;
  referredByCode: string | null;
  idea: string | null;
  blocker: string | null;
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
