import {
  REFERRAL_CODE_PLACEHOLDER,
  REFERRAL_URL_PROTOCOLS,
  REFERRAL_URL_TEMPLATE_MAX_LENGTH,
  SIGN_UP_URL_MAX_LENGTH,
} from './early-access.constants.js';
import type { EarlyAccessSettingsState } from './early-access.types.js';
import { EarlyAccessRequestInvalidError } from './errors.js';

function assertReferralUrlTemplate(template: string): void {
  const placeholders = template.split(REFERRAL_CODE_PLACEHOLDER).length - 1;
  if (placeholders !== 1 || template.length > REFERRAL_URL_TEMPLATE_MAX_LENGTH) {
    throw new EarlyAccessRequestInvalidError(
      `referralUrlTemplate must contain ${REFERRAL_CODE_PLACEHOLDER} exactly once`,
    );
  }
  let url: URL;
  try {
    url = new URL(template.replace(REFERRAL_CODE_PLACEHOLDER, 'code'));
  } catch {
    throw new EarlyAccessRequestInvalidError('referralUrlTemplate must be an absolute URL');
  }
  if (!REFERRAL_URL_PROTOCOLS.includes(url.protocol)) {
    throw new EarlyAccessRequestInvalidError('referralUrlTemplate must be an http(s) URL');
  }
}

function assertSignUpUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new EarlyAccessRequestInvalidError('signUpUrl must be an absolute URL');
  }
  if (url.length > SIGN_UP_URL_MAX_LENGTH || !REFERRAL_URL_PROTOCOLS.includes(parsed.protocol)) {
    throw new EarlyAccessRequestInvalidError(
      `signUpUrl must be an http(s) URL of at most ${SIGN_UP_URL_MAX_LENGTH} characters`,
    );
  }
}

// Early access settings of the instance, managed through the admin API. A new instance has
// no referral link template (only referral codes are exposed until one is configured) and no
// sign-up URL (inviting needs one).
export class EarlyAccessSettings {
  private constructor(private state: EarlyAccessSettingsState) {}

  static initial(): EarlyAccessSettings {
    return new EarlyAccessSettings({ referralUrlTemplate: null, signUpUrl: null, updatedAt: null });
  }

  static restore(state: EarlyAccessSettingsState): EarlyAccessSettings {
    return new EarlyAccessSettings({ ...state });
  }

  changeReferralUrlTemplate(template: string | null, now: Date): void {
    if (template !== null) {
      assertReferralUrlTemplate(template);
    }
    this.state = { ...this.state, referralUrlTemplate: template, updatedAt: now };
  }

  // Where an invited address creates its account; null until configured, and inviting needs it.
  changeSignUpUrl(url: string | null, now: Date): void {
    if (url !== null) {
      assertSignUpUrl(url);
    }
    this.state = { ...this.state, signUpUrl: url, updatedAt: now };
  }

  get signUpUrl(): string | null {
    return this.state.signUpUrl;
  }

  referralUrlFor(referralCode: string): string | null {
    return this.state.referralUrlTemplate?.replace(REFERRAL_CODE_PLACEHOLDER, referralCode) ?? null;
  }

  toState(): EarlyAccessSettingsState {
    return { ...this.state };
  }
}
