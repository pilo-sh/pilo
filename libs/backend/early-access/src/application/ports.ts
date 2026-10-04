import type { EarlyAccessRequest } from '../domain/early-access-request.js';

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

export const EARLY_ACCESS_REQUEST_REPOSITORY = Symbol('EARLY_ACCESS_REQUEST_REPOSITORY');
export const REFERRAL_CODE_GENERATOR = Symbol('REFERRAL_CODE_GENERATOR');
