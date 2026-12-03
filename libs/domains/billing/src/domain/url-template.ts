import { URL_TEMPLATE_MAX_LENGTH } from './billing.constants.js';
import { BillingInvalidError } from './errors.js';

// Return URLs come from the instance, never from the caller: no open redirect.
export function assertUrlTemplate(field: string, value: string | null): void {
  if (value === null) {
    return;
  }
  let url: URL | null = null;
  try {
    url = new URL(value.replaceAll('{', '').replaceAll('}', ''));
  } catch {
    url = null;
  }
  if (
    !url ||
    !['https:', 'http:'].includes(url.protocol) ||
    value.length > URL_TEMPLATE_MAX_LENGTH
  ) {
    throw new BillingInvalidError(`${field} must be an absolute http(s) URL`);
  }
}
