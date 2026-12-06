import type { RateLimitRule } from '@pilo/rate-limit';

export const CONTACT_MESSAGE_REPOSITORY = Symbol('CONTACT_MESSAGE_REPOSITORY');
export const CONTACT_TOPIC_REPOSITORY = Symbol('CONTACT_TOPIC_REPOSITORY');
export const CONTACT_SETTINGS_REPOSITORY = Symbol('CONTACT_SETTINGS_REPOSITORY');
// Provided by apps/api, which connects it to the notifications domain.
export const CONTACT_TEAM_NOTIFIER = Symbol('CONTACT_TEAM_NOTIFIER');

const ONE_HOUR_IN_SECONDS = 3600;

// Public endpoint (docs/platform-needs.md): limited per visitor IP and per address.
// Initial values, to be tuned with real traffic.
export const CONTACT_RATE_LIMITS = {
  perIp: { name: 'contact.send.ip', limit: 5, windowSeconds: ONE_HOUR_IN_SECONDS },
  perEmail: { name: 'contact.send.email', limit: 3, windowSeconds: ONE_HOUR_IN_SECONDS },
} satisfies Record<string, RateLimitRule>;

export const CONTACT_MESSAGE_LIST_LIMITS = { default: 50, max: 100 } as const;
