import type { EarlyAccessRequest } from '../domain/early-access-request.js';
import type { Profile } from '../domain/early-access.types.js';

// Ports implemented by the infrastructure layer.

export type InsertResult = 'inserted' | 'email_taken' | 'referral_code_taken';

export interface EarlyAccessRequestRepository {
  findById(id: string): Promise<EarlyAccessRequest | null>;
  findByEmail(email: string): Promise<EarlyAccessRequest | null>;
  insert(request: EarlyAccessRequest): Promise<InsertResult>;
  update(request: EarlyAccessRequest): Promise<void>;
}

export interface ReferralCodeGenerator {
  generate(): string;
}

export type Clock = () => Date;

// Use case inputs and results.

export interface RequestEarlyAccessInput {
  email: string;
  profile?: Profile;
  locale: string;
  referredByCode?: string;
  clientIp: string;
}

export interface RequestEarlyAccessResult {
  request: EarlyAccessRequest;
  created: boolean;
}

export interface DescribeEarlyAccessProjectInput {
  requestId: string;
  idea?: string;
  blocker?: string;
  clientIp: string;
}
