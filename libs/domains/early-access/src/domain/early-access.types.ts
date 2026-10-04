// A code of the instance's profile whitelist.
export type Profile = string;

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

export interface EarlyAccessProfileState {
  code: Profile;
  createdAt: Date;
}

export interface EarlyAccessSettingsState {
  referralUrlTemplate: string | null;
  updatedAt: Date | null;
}
