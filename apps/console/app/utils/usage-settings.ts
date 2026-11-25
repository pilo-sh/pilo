import {
  DEBT_LIMIT_MAX,
  DURATION_UNITS,
  RATE_PATTERN,
  RESERVATION_TTL_MAX_SECONDS,
  RESERVATION_TTL_MIN_SECONDS,
  USAGE_UNIT_NAME_MAX_LENGTH,
} from '~/console.constants';
import type {
  DurationForm,
  DurationUnit,
  UsageSettings,
  UsageSettingsForm,
  UsageSettingsInput,
} from '~/console.types';

// A duration in the largest unit it is a whole number of (1 hour, 24 hours → 1 day).
export function durationForm(seconds: number): DurationForm {
  const unit = (['days', 'hours', 'minutes'] as const).find(
    (one) => seconds % DURATION_UNITS[one] === 0,
  );
  return unit
    ? { amount: String(seconds / DURATION_UNITS[unit]), unit }
    : { amount: String(Math.round(seconds / DURATION_UNITS.minutes)), unit: 'minutes' };
}

// The seconds a typed duration stands for; undefined while it is not a whole positive number.
export function durationSeconds(form: DurationForm): number | undefined {
  return /^\d+$/.test(form.amount.trim())
    ? Number(form.amount.trim()) * DURATION_UNITS[form.unit as DurationUnit]
    : undefined;
}

export function usageSettingsForm(settings: UsageSettings): UsageSettingsForm {
  return {
    unitName: settings.unitName,
    reservationPolicy: settings.reservationPolicy,
    debtLimit: String(settings.debtLimit),
    defaultTtl: durationForm(settings.reservationDefaultTtlSeconds),
    maxTtl: durationForm(settings.reservationMaxTtlSeconds),
  };
}

const debt = (typed: string) => Number(typed.trim().replace(',', '.'));
const ttlValid = (seconds: number | undefined) =>
  seconds !== undefined &&
  seconds >= RESERVATION_TTL_MIN_SECONDS &&
  seconds <= RESERVATION_TTL_MAX_SECONDS;

// What the API would refuse: no unit name, a debt limit that is not a credit amount, durations
// outside 1 minute to 7 days, or a default beyond the maximum.
export function usageSettingsProblems(form: UsageSettingsForm): string[] {
  const name = form.unitName.trim();
  const defaultTtl = durationSeconds(form.defaultTtl);
  const maxTtl = durationSeconds(form.maxTtl);
  return [
    ...(name && name.length <= USAGE_UNIT_NAME_MAX_LENGTH ? [] : ['unitName']),
    ...(RATE_PATTERN.test(form.debtLimit.trim()) && debt(form.debtLimit) <= DEBT_LIMIT_MAX
      ? []
      : ['debtLimit']),
    ...(ttlValid(defaultTtl) ? [] : ['defaultTtl']),
    ...(ttlValid(maxTtl) ? [] : ['maxTtl']),
    ...(defaultTtl !== undefined && maxTtl !== undefined && defaultTtl > maxTtl
      ? ['defaultOverMax']
      : []),
  ];
}

// Only what changed, once the form has no problem.
export function usageSettingsChanges(
  form: UsageSettingsForm,
  stored: UsageSettings,
): UsageSettingsInput {
  const changes: UsageSettingsInput = {};
  if (form.unitName.trim() !== stored.unitName) {
    changes.unitName = form.unitName.trim();
  }
  if (form.reservationPolicy !== stored.reservationPolicy) {
    changes.reservationPolicy = form.reservationPolicy;
  }
  if (debt(form.debtLimit) !== stored.debtLimit) {
    changes.debtLimit = debt(form.debtLimit);
  }
  const defaultTtl = durationSeconds(form.defaultTtl);
  if (defaultTtl !== undefined && defaultTtl !== stored.reservationDefaultTtlSeconds) {
    changes.reservationDefaultTtlSeconds = defaultTtl;
  }
  const maxTtl = durationSeconds(form.maxTtl);
  if (maxTtl !== undefined && maxTtl !== stored.reservationMaxTtlSeconds) {
    changes.reservationMaxTtlSeconds = maxTtl;
  }
  return changes;
}
