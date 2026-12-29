import { ApplicationEmailInvalidError } from './errors.js';
import {
  EMAIL_MAX_LENGTH,
  EMAIL_PATTERN,
  HTML_BODY_MAX_LENGTH,
  LINE_BREAK_PATTERN,
  SUBJECT_MAX_LENGTH,
  TEXT_BODY_MAX_LENGTH,
} from './notifications.constants.js';
import type { ApplicationEmail } from './notifications.types.js';

function isWritten(value: string, max: number): boolean {
  return value.trim().length > 0 && value.length <= max;
}

// One recipient, one line of subject, and both bodies: a mail program without HTML reads the text.
export function assertApplicationEmail({ to, subject, text, html }: ApplicationEmail): void {
  if (to.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(to)) {
    throw new ApplicationEmailInvalidError('to must be an email address');
  }
  if (!isWritten(subject, SUBJECT_MAX_LENGTH) || LINE_BREAK_PATTERN.test(subject)) {
    throw new ApplicationEmailInvalidError(
      `subject must be one line of 1 to ${SUBJECT_MAX_LENGTH} characters`,
    );
  }
  if (!isWritten(text, TEXT_BODY_MAX_LENGTH)) {
    throw new ApplicationEmailInvalidError(
      `text must contain between 1 and ${TEXT_BODY_MAX_LENGTH} characters`,
    );
  }
  if (!isWritten(html, HTML_BODY_MAX_LENGTH)) {
    throw new ApplicationEmailInvalidError(
      `html must contain between 1 and ${HTML_BODY_MAX_LENGTH} characters`,
    );
  }
}
