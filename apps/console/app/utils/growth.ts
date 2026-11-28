import {
  NOTIFICATION_EMAIL_MAX_LENGTH,
  NOTIFICATION_EMAIL_PATTERN,
  REFERRAL_CODE_PLACEHOLDER,
  REFERRAL_URL_PROTOCOLS,
  REFERRAL_URL_TEMPLATE_MAX_LENGTH,
} from '~/console.constants';

// A typed whitelist code, as the API expects it: trimmed, in capitals.
export function growthCode(typed: string): string {
  return typed.trim().toUpperCase();
}

// Whether a referral link template is acceptable: empty (no link), or an absolute http(s) address
// holding {code} exactly once.
export function referralTemplateValid(template: string): boolean {
  const value = template.trim();
  if (!value) {
    return true;
  }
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

// The addresses in a typed text (spaces, commas, semicolons or new lines between them).
export function parseEmails(typed: string): string[] {
  return typed.split(/[\s,;]+/).filter(Boolean);
}
