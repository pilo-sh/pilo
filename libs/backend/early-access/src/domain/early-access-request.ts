import { EarlyAccessRequestInvalidError } from './errors.js';

// Profiles a visitor may declare on the public landing (docs/platform-needs.md).
export const PROFILES = ['FREELANCE', 'STARTUP', 'SMB', 'AGENCY', 'CURIOUS'] as const;
export type Profile = (typeof PROFILES)[number];

// Personal referral code, shared as `acme.example/r/{code}`: 8 lowercase Crockford base32 chars.
export const REFERRAL_CODE_PATTERN = /^[0-9a-hjkmnp-tv-z]{8}$/;
export const LOCALE_PATTERN = /^[a-z]{2}(-[A-Z]{2})?$/;
export const PROJECT_DESCRIPTION_MAX_LENGTH = 2000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) {
    throw new EarlyAccessRequestInvalidError('Invalid email address');
  }
  return normalized;
}

function assertLocale(locale: string): void {
  if (!LOCALE_PATTERN.test(locale)) {
    throw new EarlyAccessRequestInvalidError(`Invalid locale "${locale}"`);
  }
}

function assertReferralCode(code: string): void {
  if (!REFERRAL_CODE_PATTERN.test(code)) {
    throw new EarlyAccessRequestInvalidError('Invalid referral code');
  }
}

function normalizeDescription(value: string | undefined, field: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > PROJECT_DESCRIPTION_MAX_LENGTH) {
    throw new EarlyAccessRequestInvalidError(
      `${field} must contain between 1 and ${PROJECT_DESCRIPTION_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

// An address asking for early access from the public landing, without an account. One request
// per address: asking again keeps the same request and the same personal referral code.
export class EarlyAccessRequest {
  private constructor(private state: EarlyAccessRequestState) {}

  static submit(input: {
    id: string;
    email: string;
    profile?: Profile;
    locale: string;
    referralCode: string;
    referredByCode?: string;
    now: Date;
  }): EarlyAccessRequest {
    assertLocale(input.locale);
    assertReferralCode(input.referralCode);
    if (input.referredByCode !== undefined) {
      assertReferralCode(input.referredByCode);
    }
    return new EarlyAccessRequest({
      id: input.id,
      email: normalizeEmail(input.email),
      profile: input.profile ?? null,
      locale: input.locale,
      referralCode: input.referralCode,
      referredByCode: input.referredByCode ?? null,
      idea: null,
      blocker: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: EarlyAccessRequestState): EarlyAccessRequest {
    return new EarlyAccessRequest({ ...state });
  }

  // The same address asks again: the latest declared profile and page language are kept.
  // Identity, referral code and referral attribution never change.
  resubmit(input: { profile?: Profile; locale: string; now: Date }): void {
    assertLocale(input.locale);
    this.state = {
      ...this.state,
      profile: input.profile ?? this.state.profile,
      locale: input.locale,
      updatedAt: input.now,
    };
  }

  // The idea and what blocks the person, told in the landing chat after the address.
  describeProject(input: { idea?: string; blocker?: string; now: Date }): void {
    const idea = normalizeDescription(input.idea, 'idea');
    const blocker = normalizeDescription(input.blocker, 'blocker');
    if (idea === undefined && blocker === undefined) {
      throw new EarlyAccessRequestInvalidError('An idea or a blocker is required');
    }
    this.state = {
      ...this.state,
      idea: idea ?? this.state.idea,
      blocker: blocker ?? this.state.blocker,
      updatedAt: input.now,
    };
  }

  get id(): string {
    return this.state.id;
  }

  get email(): string {
    return this.state.email;
  }

  toState(): EarlyAccessRequestState {
    return { ...this.state };
  }
}
