import type { JobDefinition } from '@pilo-platform/jobs';
import type { OutgoingEmail } from './notifications.types.js';

export const EMAIL_SETTINGS_REPOSITORY = Symbol('EMAIL_SETTINGS_REPOSITORY');
export const EMAIL_TEMPLATE_REPOSITORY = Symbol('EMAIL_TEMPLATE_REPOSITORY');
export const EMAIL_TRANSPORT = Symbol('EMAIL_TRANSPORT');

// Delivery is retried with backoff for about an hour (30 s, 1 min, 2 min… up to 8 attempts),
// long enough to survive an SMTP outage or settings being fixed by the admin.
export const DELIVER_EMAIL_JOB: JobDefinition<OutgoingEmail> = {
  name: 'notifications.deliver-email',
  retryLimit: 8,
  retryDelaySeconds: 30,
  retryBackoff: true,
  expireInSeconds: 120,
};
