import {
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
