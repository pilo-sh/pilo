import type { RateLimitRule } from '@pilo/rate-limit';

export const EARLY_ACCESS_REQUEST_REPOSITORY = Symbol('EARLY_ACCESS_REQUEST_REPOSITORY');
export const REFERRAL_CODE_GENERATOR = Symbol('REFERRAL_CODE_GENERATOR');
export const EARLY_ACCESS_PROFILE_REPOSITORY = Symbol('EARLY_ACCESS_PROFILE_REPOSITORY');
export const EARLY_ACCESS_SETTINGS_REPOSITORY = Symbol('EARLY_ACCESS_SETTINGS_REPOSITORY');
export const EARLY_ACCESS_GRANTER = Symbol('EARLY_ACCESS_GRANTER');
export const EARLY_ACCESS_INVITATION_NOTIFIER = Symbol('EARLY_ACCESS_INVITATION_NOTIFIER');

// Referral codes are random: a collision is retried with a new code a few times.
export const MAX_REFERRAL_CODE_ATTEMPTS = 5;

const ONE_HOUR_IN_SECONDS = 3600;

// Public endpoints (docs/platform-needs.md): limited per visitor IP and per address.
// Initial values, to be tuned with real traffic.
export const EARLY_ACCESS_RATE_LIMITS = {
  requestPerIp: { name: 'early-access.request.ip', limit: 10, windowSeconds: ONE_HOUR_IN_SECONDS },
  requestPerEmail: {
    name: 'early-access.request.email',
    limit: 5,
    windowSeconds: ONE_HOUR_IN_SECONDS,
  },
  describePerIp: {
    name: 'early-access.describe.ip',
    limit: 30,
    windowSeconds: ONE_HOUR_IN_SECONDS,
  },
  describePerEmail: {
    name: 'early-access.describe.email',
    limit: 10,
    windowSeconds: ONE_HOUR_IN_SECONDS,
  },
} satisfies Record<string, RateLimitRule>;

export const EARLY_ACCESS_REQUEST_LIST_LIMITS = { default: 50, max: 100 } as const;
