import {
  MAX_NOTIFICATION_RECIPIENTS,
  NOTIFICATION_EMAIL_MAX_LENGTH,
  NOTIFICATION_EMAIL_PATTERN,
  REFERRAL_CODE_PLACEHOLDER,
  REFERRAL_URL_PROTOCOLS,
  REFERRAL_URL_TEMPLATE_MAX_LENGTH,
  SIGN_UP_URL_MAX_LENGTH,
} from './growth.constants';
import type { EmailsFlush } from './growth.types';

// The rules of the public forms' settings: what the API would refuse, said before sending.

// A typed whitelist code, as the API expects it: trimmed, in capitals.
export function growthCode(typed: string): string {
  return typed.trim().toUpperCase();
}

// Whether a sign-up address is acceptable: empty (no invitation), or an absolute http(s) address.
export function signUpUrlValid(address: string): boolean {
  const value = address.trim();
  if (!value) return true;
  if (value.length > SIGN_UP_URL_MAX_LENGTH) return false;
  try {
    const url = new URL(value);
    return REFERRAL_URL_PROTOCOLS.includes(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
}

// Whether a referral link template is acceptable: empty (no link), or an absolute http(s) address
// holding {code} exactly once.
export function referralTemplateValid(template: string): boolean {
  const value = template.trim();
  if (!value) return true;
  if (
    value.length > REFERRAL_URL_TEMPLATE_MAX_LENGTH ||
    value.split(REFERRAL_CODE_PLACEHOLDER).length !== 2
  ) {
    return false;
  }
  try {
    const url = new URL(value.replace(REFERRAL_CODE_PLACEHOLDER, 'code'));
    return REFERRAL_URL_PROTOCOLS.includes(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
}

// Whether an address can be told of new contact messages.
export function notificationEmailValid(email: string): boolean {
  return email.length <= NOTIFICATION_EMAIL_MAX_LENGTH && NOTIFICATION_EMAIL_PATTERN.test(email);
}

// The typed text flushed into the addresses (spaces, commas, semicolons or new lines between
// them): an address already there is skipped; what is not an address, or beyond the limit,
// stays typed.
export function flushEmails(emails: readonly string[], typed: string): EmailsFlush {
  const known = new Set(emails.map((email) => email.toLowerCase()));
  const added: string[] = [];
  const kept: string[] = [];
  for (const email of typed.split(/[\s,;]+/).filter(Boolean)) {
    if (known.has(email.toLowerCase())) continue;
    if (
      notificationEmailValid(email) &&
      emails.length + added.length < MAX_NOTIFICATION_RECIPIENTS
    ) {
      added.push(email);
      known.add(email.toLowerCase());
    } else {
      kept.push(email);
    }
  }
  return { emails: [...emails, ...added], kept };
}

export function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((one, index) => one === b[index]);
}
