import { SecretDecryptionError } from '@pilo/encryption';
import type { JobDefinition } from '@pilo/jobs';
import type { EmailDeliveryJob } from './notifications.types.js';

export const EMAIL_SETTINGS_REPOSITORY = Symbol('EMAIL_SETTINGS_REPOSITORY');
export const EMAIL_TEMPLATE_REPOSITORY = Symbol('EMAIL_TEMPLATE_REPOSITORY');
export const EMAIL_TRANSPORT = Symbol('EMAIL_TRANSPORT');
export const SMTP_DESTINATIONS = Symbol('SMTP_DESTINATIONS');

// Delivery is retried with backoff for about an hour (30 s, 1 min, 2 min… up to 8 attempts),
// long enough to survive an SMTP outage or settings being fixed by the admin. A job never waits
// more than a day, and a delivered or failed one is deleted after an hour: the sealed email has
// no use once delivered, and the secrets it carries are short-lived.
export const DELIVER_EMAIL_JOB: JobDefinition<EmailDeliveryJob> = {
  name: 'notifications.deliver-email',
  retryLimit: 8,
  retryDelaySeconds: 30,
  retryBackoff: true,
  expireInSeconds: 120,
  retentionSeconds: 86_400,
  deleteAfterSeconds: 3_600,
  trustedErrors: [SecretDecryptionError],
};
