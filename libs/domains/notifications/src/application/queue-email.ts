import type { SecretCipher } from '@pilo/encryption';
import type { JobQueue } from '@pilo/jobs';
import { assertEmailType } from '../domain/email-type.js';
import { EmailSettingsInvalidError } from '../domain/errors.js';
import { EMAIL_PATTERN } from '../domain/notifications.constants.js';
import { DELIVER_EMAIL_JOB } from './notifications.constants.js';
import type { OutgoingEmail, QueueEmailOptions } from './notifications.types.js';

// Public entry point for other domains: the email is delivered by the worker, with retries. The
// job holds it sealed with the instance key (#88).
export class QueueEmail {
  constructor(
    private readonly jobs: JobQueue,
    private readonly cipher: SecretCipher,
  ) {}

  async execute(email: OutgoingEmail, options: QueueEmailOptions = {}): Promise<void> {
    const type = assertEmailType(email.type);
    if (!EMAIL_PATTERN.test(email.to)) {
      throw new EmailSettingsInvalidError('to must be an email address');
    }
    const { to, locale, variables } = email;
    await this.jobs.enqueue(
      DELIVER_EMAIL_JOB,
      { type, sealed: this.cipher.encrypt(JSON.stringify({ to, locale, variables })) },
      options.singletonKey ? { singletonKey: options.singletonKey } : undefined,
    );
  }
}
