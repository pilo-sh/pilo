import { SecretDecryptionError } from '@pilo/encryption';
import type { JobDefinition } from '@pilo/jobs';
import type { RateLimitRule } from '@pilo/rate-limit';
import type { ApplicationEmailJob, EmailDeliveryJob } from './notifications.types.js';

export const EMAIL_SETTINGS_REPOSITORY = Symbol('EMAIL_SETTINGS_REPOSITORY');
export const EMAIL_TEMPLATE_REPOSITORY = Symbol('EMAIL_TEMPLATE_REPOSITORY');
export const EMAIL_TRANSPORT = Symbol('EMAIL_TRANSPORT');
export const SMTP_DESTINATIONS = Symbol('SMTP_DESTINATIONS');
// Operator notifications (#544): their stores, and the ports other domains fill through bridges.
export const OPERATOR_NOTIFICATION_PREFERENCES = Symbol('OPERATOR_NOTIFICATION_PREFERENCES');
export const OPERATOR_NOTIFICATION_CURSOR = Symbol('OPERATOR_NOTIFICATION_CURSOR');
export const OPERATOR_EVENT_FEED = Symbol('OPERATOR_EVENT_FEED');
export const OPERATOR_RECIPIENTS = Symbol('OPERATOR_RECIPIENTS');
export const OPERATOR_EVENT_DETAILS = Symbol('OPERATOR_EVENT_DETAILS');

// The worker reads the new sales events this often, this many at a time.
export const OPERATOR_NOTIFICATION_TICK_MS = 30_000;
export const OPERATOR_NOTIFICATION_BATCH = 100;
// Events younger than this wait for the next tick: one written by a transaction still open when
// the worker reads is not passed over.
export const OPERATOR_NOTIFICATION_SETTLE_MS = 15_000;
// Shown in an email for what the event does not say.
export const OPERATOR_EMAIL_MISSING_VALUE = '-';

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

// The same policy for the emails the application writes, in a queue of their own: many of
// them never delay a sign-in code.
export const DELIVER_APPLICATION_EMAIL_JOB: JobDefinition<ApplicationEmailJob> = {
  ...DELIVER_EMAIL_JOB,
  name: 'notifications.deliver-application-email',
};

// A leaked key must never make the instance a spam relay: its sending domain also carries the
// sign-in codes. Checked from the narrowest to the widest, so a refused call spends no more.
export const APPLICATION_EMAIL_RATE_LIMITS = {
  perRecipient: { name: 'emails.send.recipient', limit: 30, windowSeconds: 3600 },
  perApiKey: { name: 'emails.send.api-key', limit: 500, windowSeconds: 3600 },
  perInstance: { name: 'emails.send.instance', limit: 1000, windowSeconds: 3600 },
} satisfies Record<string, RateLimitRule>;

// The subject of the instance-wide counter: one instance serves one application.
export const APPLICATION_EMAIL_INSTANCE_SUBJECT = 'instance';
