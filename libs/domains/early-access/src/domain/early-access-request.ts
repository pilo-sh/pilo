import {
  EMAIL_PATTERN,
  LOCALE_PATTERN,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  REFERRAL_CODE_PATTERN,
} from './early-access.constants.js';
import type {
  DescribeProject,
  EarlyAccessRequestState,
  EarlyAccessRequestStatus,
  ResubmitEarlyAccessRequest,
  SubmitEarlyAccessRequest,
} from './early-access.types.js';
import { EarlyAccessRequestAlreadyInvitedError, EarlyAccessRequestInvalidError } from './errors.js';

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

  static submit(input: SubmitEarlyAccessRequest): EarlyAccessRequest {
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
      invitedAt: null,
      declinedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: EarlyAccessRequestState): EarlyAccessRequest {
    return new EarlyAccessRequest({ ...state });
  }

  // The same address asks again: the latest declared profile and page language are kept.
  // Identity, referral code and referral attribution never change.
  resubmit(input: ResubmitEarlyAccessRequest): void {
    assertLocale(input.locale);
    this.state = {
      ...this.state,
      profile: input.profile ?? this.state.profile,
      locale: input.locale,
      updatedAt: input.now,
    };
  }

  // The idea and what blocks the person, told in the landing chat after the address.
  describeProject(input: DescribeProject): void {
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

  // An admin lets the address in. Inviting again keeps the first date: the admin may resend
  // the invitation, and the access follows the same address.
  invite(now: Date): void {
    this.state = {
      ...this.state,
      invitedAt: this.state.invitedAt ?? now,
      declinedAt: null,
      updatedAt: now,
    };
  }

  // An admin turns it down (#522): nothing is sent, the person learns nothing from the public
  // form, and the address may still be invited later. An invited address already has access:
  // declining it is refused. Declining again keeps the first date.
  decline(now: Date): void {
    if (this.invited) {
      throw new EarlyAccessRequestAlreadyInvitedError();
    }
    this.state = { ...this.state, declinedAt: this.state.declinedAt ?? now, updatedAt: now };
  }

  get id(): string {
    return this.state.id;
  }

  get locale(): string {
    return this.state.locale;
  }

  get invited(): boolean {
    return this.state.invitedAt !== null;
  }

  get status(): EarlyAccessRequestStatus {
    if (this.invited) {
      return 'invited';
    }
    return this.state.declinedAt === null ? 'pending' : 'declined';
  }

  get email(): string {
    return this.state.email;
  }

  toState(): EarlyAccessRequestState {
    return { ...this.state };
  }
}
