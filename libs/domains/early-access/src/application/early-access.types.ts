import type { EarlyAccessProfile } from '../domain/early-access-profile.js';
import type { EarlyAccessRequest } from '../domain/early-access-request.js';
import type { EarlyAccessSettings } from '../domain/early-access-settings.js';
import type { EarlyAccessRequestStatus, Profile } from '../domain/early-access.types.js';

// Ports implemented by the infrastructure layer.

export type InsertResult = 'inserted' | 'email_taken' | 'referral_code_taken';

export interface EarlyAccessRequestRepository {
  findById(id: string): Promise<EarlyAccessRequest | null>;
  findByEmail(email: string): Promise<EarlyAccessRequest | null>;
  insert(request: EarlyAccessRequest): Promise<InsertResult>;
  update(request: EarlyAccessRequest): Promise<void>;
  // false when no such request (#522).
  delete(id: string): Promise<boolean>;
  // Admin: one page of requests, newest first (by id), with how many requests each referred.
  list(criteria: EarlyAccessRequestCriteria): Promise<EarlyAccessRequestListing[]>;
}

export interface EarlyAccessProfileRepository {
  exists(code: Profile): Promise<boolean>;
  list(): Promise<EarlyAccessProfile[]>;
  // false when the code is already in the whitelist.
  insert(profile: EarlyAccessProfile): Promise<boolean>;
  // false when the code was not in the whitelist.
  delete(code: Profile): Promise<boolean>;
}

export interface EarlyAccessSettingsRepository {
  get(): Promise<EarlyAccessSettings>;
  save(settings: EarlyAccessSettings): Promise<void>;
}

export interface ReferralCodeGenerator {
  generate(): string;
}

export type Clock = () => Date;

// Ports implemented by the composition root with other domains (docs/ARCHITECTURE.md).

// Gives the account of an invited address access, when it already exists; an address that
// signs up later gets it at sign-up.
export interface EarlyAccessGranter {
  grantByEmail(email: string): Promise<void>;
}

export interface EarlyAccessInvitation {
  email: string;
  locale: string;
  signUpUrl: string;
}

export interface EarlyAccessInvitationNotifier {
  notifyInvited(invitation: EarlyAccessInvitation): Promise<void>;
}

// Use case inputs and results.

export interface RequestEarlyAccessInput {
  email: string;
  profile?: Profile;
  locale: string;
  referredByCode?: string;
  clientIp: string;
}

export interface EarlyAccessRequestView {
  request: EarlyAccessRequest;
  // Built from the instance's referral link template; null until one is configured.
  referralUrl: string | null;
}

export interface RequestEarlyAccessResult extends EarlyAccessRequestView {
  created: boolean;
}

export interface DescribeEarlyAccessProjectInput {
  requestId: string;
  idea?: string;
  blocker?: string;
  clientIp: string;
}

export interface EarlyAccessRequestCriteria {
  status?: EarlyAccessRequestStatus;
  profile?: Profile;
  // Requests older than this one (its id), for the next page.
  before?: string;
  limit: number;
}

export interface EarlyAccessRequestListing {
  request: EarlyAccessRequest;
  // Requests made with this request's referral code.
  referrals: number;
}

export interface EarlyAccessRequestPage {
  items: EarlyAccessRequestListing[];
  nextCursor: string | null;
}
