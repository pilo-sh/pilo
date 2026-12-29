import type { SecretCipher } from '@pilo/encryption';
import type { JobQueue } from '@pilo/jobs';
import type { RateLimiter } from '@pilo/rate-limit';
import { assertApplicationEmail } from '../domain/application-email.js';
import { EmailNotConfiguredError } from '../domain/errors.js';
import {
  APPLICATION_EMAIL_RATE_LIMITS,
  DELIVER_APPLICATION_EMAIL_JOB,
} from './notifications.constants.js';
import type { EmailSettingsRepository } from './notifications.types.js';
import type { ApplicationEmail } from '../domain/notifications.types.js';

// An email the application wrote itself, to one person. It leaves as Pilo's own do: from the
// instance's address, by the worker, with retries, sealed while it waits. Unlike them it is refused
// at once without settings: the application's backend is there to be told.
export class SendApplicationEmail {
  constructor(
    private readonly settings: EmailSettingsRepository,
    private readonly jobs: JobQueue,
    private readonly cipher: SecretCipher,
    private readonly rateLimiter: RateLimiter,
  ) {}

  async execute(email: ApplicationEmail): Promise<void> {
    assertApplicationEmail(email);
    if (!(await this.settings.get())) {
      throw new EmailNotConfiguredError();
    }
    // One address is never flooded, whatever loops in the application.
    await this.rateLimiter.consume(
      APPLICATION_EMAIL_RATE_LIMITS.perRecipient,
      email.to.toLowerCase(),
    );
    const { to, subject, text, html } = email;
    await this.jobs.enqueue(DELIVER_APPLICATION_EMAIL_JOB, {
      sealed: this.cipher.encrypt(JSON.stringify({ to, subject, text, html })),
    });
  }
}
