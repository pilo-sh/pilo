import type { DurationUnit, ReservationPolicy } from './usage.types';

// The admin API of usage (libs/domains/usage, usage-admin.controller.ts) and the API keys.
export const USAGE_API = {
  meters: '/v1/admin/usage/meters',
  sources: '/v1/admin/usage/sources',
  pricingVersions: '/v1/admin/usage/pricing-versions',
  settings: '/v1/admin/usage/settings',
  apiKeys: '/v1/admin/api-keys',
} as const;

export const USAGE_QUERY_KEYS = {
  meters: ['usage', 'meters'],
  sources: ['usage', 'sources'],
  pricingVersions: ['usage', 'pricing-versions'],
  settings: ['usage', 'settings'],
  apiKeys: ['usage', 'api-keys'],
} as const;

// A meter's rules (libs/domains/usage, usage.constants.ts).
export const METER_KEY_PATTERN = /^[a-z][a-z0-9_.-]{0,63}$/;
export const METER_KEY_MAX_LENGTH = 64;
export const METER_UNIT_MAX_LENGTH = 30;
export const METER_DESCRIPTION_MAX_LENGTH = 300;

// A source's rules, and the scope a key needs to report usage (libs/shared/http).
export const SOURCE_KEY_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,49}$/;
export const SOURCE_KEY_MAX_LENGTH = 50;
export const SOURCE_NAME_MAX_LENGTH = 100;
export const USAGE_REPORT_SCOPE = 'usage.write';

// A pricing version's rules (libs/domains/usage, usage.constants.ts and pricing-version.ts).
export const DIMENSION_KEY_PATTERN = /^[a-z][a-z0-9_.-]{0,31}$/;
export const DIMENSION_VALUE_MAX_LENGTH = 64;
export const MAX_DIMENSIONS = 10;
export const MAX_RULES_PER_VERSION = 500;
export const RATE_MAX = 1_000_000;
// A rate in credits per unit: 6 decimals at most.
export const RATE_PATTERN = /^\d+([.,]\d{1,6})?$/;
export const PRIORITY_PATTERN = /^-?\d+$/;
export const CREDITS_FRACTION_DIGITS = 6;
// Keys that end a typed condition and add it.
export const CONDITION_SEPARATOR_KEYS: readonly string[] = ['Enter', ','];

// The usage settings' rules (libs/domains/usage, usage-settings.ts).
export const USAGE_UNIT_NAME_MAX_LENGTH = 50;
export const RESERVATION_POLICIES: readonly ReservationPolicy[] = [
  'DENY_OVER_AVAILABLE',
  'ALLOW_DEBT',
];
export const RESERVATION_TTL_MIN_SECONDS = 60;
export const RESERVATION_TTL_MAX_SECONDS = 7 * 86_400;
export const DEBT_LIMIT_MAX = 1_000_000_000;
// The units a reservation's duration is typed in, in seconds, the largest first.
export const DURATION_UNITS: Readonly<Record<DurationUnit, number>> = {
  days: 86_400,
  hours: 3600,
  minutes: 60,
};
export const DURATION_UNIT_ORDER: readonly DurationUnit[] = ['minutes', 'hours', 'days'];

export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;

// The three steps the empty meters list explains.
export const USAGE_STEPS = ['meter', 'source', 'pricing'] as const;
