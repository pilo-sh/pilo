import type { JobQueue } from '@pilo-platform/jobs';
import { assertEmailType } from '../domain/email-type.js';
import { EmailSettingsInvalidError } from '../domain/errors.js';
import { EMAIL_PATTERN } from '../domain/notifications.constants.js';
import { DELIVER_EMAIL_JOB } from './notifications.constants.js';
import type { OutgoingEmail } from './notifications.types.js';

// Public entry point for other domains: the email is delivered by the worker, with retries.
export class QueueEmail {
  constructor(private readonly jobs: JobQueue) {}

  async execute(email: OutgoingEmail): Promise<void> {
    assertEmailType(email.type);
    if (!EMAIL_PATTERN.test(email.to)) {
      throw new EmailSettingsInvalidError('to must be an email address');
    }
    await this.jobs.enqueue(DELIVER_EMAIL_JOB, email);
  }
}
