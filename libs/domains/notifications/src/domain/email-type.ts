import { EMAIL_TYPES } from './notifications.constants.js';
import type { EmailType } from './notifications.types.js';
import { UnknownEmailTypeError } from './errors.js';

export function isEmailType(value: string): value is EmailType {
  return (EMAIL_TYPES as readonly string[]).includes(value);
}

export function assertEmailType(value: string): EmailType {
  if (!isEmailType(value)) {
    throw new UnknownEmailTypeError(value);
  }
  return value;
}
