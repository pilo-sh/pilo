import type { SecretCipher } from '@pilo/encryption';
import type { JobQueue } from '@pilo/jobs';
import type { RateLimiter } from '@pilo/rate-limit';
import { assertApplicationEmail } from '../domain/application-email.js';
import { EmailNotConfiguredError } from '../domain/errors.js';
import type { ApplicationEmail } from '../domain/notifications.types.js';
import {
  APPLICATION_EMAIL_INSTANCE_SUBJECT,
  APPLICATION_EMAIL_RATE_LIMITS,
  DELIVER_APPLICATION_EMAIL_JOB,
} from './notifications.constants.js';
import type { EmailSettingsRepository } from './notifications.types.js';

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

  // `apiKeyId` is the key that authenticated the call: its own limit stops one leaked key.
  async execute(email: ApplicationEmail, apiKeyId: string): Promise<void> {
    assertApplicationEmail(email);
    if (!(await this.settings.get())) {
      throw new EmailNotConfiguredError();
    }
    // One address is never flooded, whatever loops in the application; nor is the domain.
    const limits = APPLICATION_EMAIL_RATE_LIMITS;
    await this.rateLimiter.consume(limits.perRecipient, email.to.toLowerCase());
    await this.rateLimiter.consume(limits.perApiKey, apiKeyId);
    await this.rateLimiter.consume(limits.perInstance, APPLICATION_EMAIL_INSTANCE_SUBJECT);
    const { to, subject, text, html } = email;
    await this.jobs.enqueue(DELIVER_APPLICATION_EMAIL_JOB, {
      sealed: this.cipher.encrypt(JSON.stringify({ to, subject, text, html })),
    });
  }
}
