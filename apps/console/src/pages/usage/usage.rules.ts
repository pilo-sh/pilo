import type { ConsoleLocale } from '@/i18n/i18n.types';
import {
  CREDITS_FRACTION_DIGITS,
  DEBT_LIMIT_MAX,
  DIMENSION_KEY_PATTERN,
  DIMENSION_VALUE_MAX_LENGTH,
  DURATION_UNITS,
  HOUR_MS,
  METER_DESCRIPTION_MAX_LENGTH,
  METER_KEY_PATTERN,
  METER_UNIT_MAX_LENGTH,
  MINUTE_MS,
  PRIORITY_PATTERN,
  RATE_MAX,
  RATE_PATTERN,
  RESERVATION_TTL_MAX_SECONDS,
  RESERVATION_TTL_MIN_SECONDS,
  SOURCE_KEY_PATTERN,
  SOURCE_NAME_MAX_LENGTH,
  USAGE_REPORT_SCOPE,
  USAGE_UNIT_NAME_MAX_LENGTH,
} from './usage.constants';
import type {
  ApiKeyState,
  DurationForm,
  InstanceApiKey,
  PricingChange,
  PricingRule,
  PricingRuleForm,
  ReservationField,
  RuleCondition,
  RuleField,
  SourceKey,
} from './usage.types';

// The rules of the usage screens: what the API would refuse, said before sending.

// A credit amount, up to 6 decimals.
export function formatCredits(locale: ConsoleLocale, value: number): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: CREDITS_FRACTION_DIGITS }).format(
    value,
  );
}

// A typed decimal (comma or point).
export function decimal(typed: string): number {
  return Number(typed.trim().replace(',', '.'));
}

export function meterProblems(
  input: { key: string; unit: string; description: string },
  isNew: boolean,
): string[] {
  const unit = input.unit.trim();
  return [
    ...(!isNew || METER_KEY_PATTERN.test(input.key.trim()) ? [] : ['key']),
    ...(!isNew || (unit && unit.length <= METER_UNIT_MAX_LENGTH) ? [] : ['unit']),
    ...(input.description.length <= METER_DESCRIPTION_MAX_LENGTH ? [] : ['description']),
  ];
}

export function sourceProblems(input: { key: string; name: string }, isNew: boolean): string[] {
  const name = input.name.trim();
  return [
    ...(!isNew || SOURCE_KEY_PATTERN.test(input.key.trim()) ? [] : ['key']),
    ...(name && name.length <= SOURCE_NAME_MAX_LENGTH ? [] : ['displayName']),
  ];
}

// Whether the API still accepts a key: revoked first, then past its expiry.
export function apiKeyState(key: InstanceApiKey, now = new Date()): ApiKeyState {
  if (key.revokedAt !== null) return 'revoked';
  return key.expiresAt !== null && new Date(key.expiresAt) <= now ? 'expired' : 'active';
}

// The keys a source reports with, as listed (unknown when the key is no longer listed).
export function sourceKeys(
  credentials: readonly string[],
  keys: readonly InstanceApiKey[],
  now = new Date(),
): SourceKey[] {
  return credentials.map((id) => {
    const key = keys.find((one) => one.id === id);
    return key ? { id, key, state: apiKeyState(key, now) } : { id, state: 'unknown' };
  });
}

// The keys a source may link: active, allowed to report usage, and not reporting for any source.
export function linkableKeys(
  keys: readonly InstanceApiKey[],
  linked: ReadonlySet<string>,
  now = new Date(),
): InstanceApiKey[] {
  return keys.filter(
    (key) =>
      apiKeyState(key, now) === 'active' &&
      key.scopes.includes(USAGE_REPORT_SCOPE) &&
      !linked.has(key.id),
  );
}

// When a key was last used: minutes or hours ago within the day, the date before.
export function usedAgo(lastUsedAt: string, locale: ConsoleLocale, now = new Date()): string {
  const at = new Date(lastUsedAt);
  const ago = now.getTime() - at.getTime();
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  if (ago < HOUR_MS) {
    return relative.format(-Math.max(1, Math.round(ago / MINUTE_MS)), 'minute');
  }
  if (at.toDateString() === now.toDateString()) {
    return relative.format(-Math.round(ago / HOUR_MS), 'hour');
  }
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(at);
}

// The conditions of a rule, sorted by key.
export function sortedDimensions(dimensions: Record<string, string>): [string, string][] {
  return Object.entries(dimensions).toSorted(([a], [b]) => a.localeCompare(b));
}

// What a rule applies to: its meter and conditions, whatever its rate.
export function ruleTarget(rule: Pick<PricingRule, 'meter' | 'dimensions'>): string {
  return `${rule.meter}|${JSON.stringify(sortedDimensions(rule.dimensions))}`;
}

// A rule's place: by meter, then the less specific first, then by conditions.
export function compareRules(a: PricingRule, b: PricingRule): number {
  return (
    a.meter.localeCompare(b.meter) ||
    Object.keys(a.dimensions).length - Object.keys(b.dimensions).length ||
    JSON.stringify(sortedDimensions(a.dimensions)).localeCompare(
      JSON.stringify(sortedDimensions(b.dimensions)),
    )
  );
}

export function ruleForm(rule?: PricingRule): PricingRuleForm {
  return {
    uid: crypto.randomUUID(),
    meter: rule?.meter ?? '',
    dimensions: rule
      ? sortedDimensions(rule.dimensions).map(([key, value]) => ({ key, value }))
      : [],
    rate: rule ? String(rule.rate) : '',
    priority: String(rule?.priority ?? 0),
  };
}

// A typed rule as the API takes it; undefined while a field is not a number.
export function ruleInput(form: PricingRuleForm): PricingRule | undefined {
  if (!RATE_PATTERN.test(form.rate.trim()) || !PRIORITY_PATTERN.test(form.priority.trim())) {
    return undefined;
  }
  return {
    meter: form.meter,
    dimensions: Object.fromEntries(form.dimensions.map(({ key, value }) => [key, value])),
    rate: decimal(form.rate),
    priority: Number(form.priority.trim()),
  };
}

// A condition typed as « key = value » (or « key=value »).
export function parseCondition(typed: string): RuleCondition | undefined {
  const at = typed.indexOf('=');
  if (at < 0) return undefined;
  const key = typed.slice(0, at).trim().toLowerCase();
  const value = typed.slice(at + 1).trim();
  return DIMENSION_KEY_PATTERN.test(key) && value && value.length <= DIMENSION_VALUE_MAX_LENGTH
    ? { key, value }
    : undefined;
}

// What the API would refuse in one rule: no meter, a rate that is not a credit amount, a
// priority that is not a whole number.
export function ruleProblems(form: PricingRuleForm): RuleField[] {
  return [
    ...(form.meter ? [] : (['meter'] as const)),
    ...(RATE_PATTERN.test(form.rate.trim()) && decimal(form.rate) <= RATE_MAX
      ? []
      : (['rate'] as const)),
    ...(PRIORITY_PATTERN.test(form.priority.trim()) &&
    Number.isSafeInteger(Number(form.priority.trim()))
      ? []
      : (['priority'] as const)),
  ];
}

// Two rules that could both apply to one event line with the same number of conditions and the
// same priority: the API refuses them (libs/domains/usage, pricing-version.ts). The same meter and
// conditions twice is refused too: one of them would never apply.
export function ruleTies(forms: readonly PricingRuleForm[]): [string, string][] {
  const rules = forms.flatMap((form) => {
    const rule = ruleInput(form);
    return rule && form.meter ? [{ uid: form.uid, rule }] : [];
  });
  return rules.flatMap(({ uid, rule: a }, index) =>
    rules.slice(index + 1).flatMap(({ uid: other, rule: b }): [string, string][] => {
      const compatible =
        a.meter === b.meter &&
        Object.entries(a.dimensions).every(
          ([key, value]) => b.dimensions[key] === undefined || b.dimensions[key] === value,
        );
      const tie =
        compatible &&
        Object.keys(a.dimensions).length === Object.keys(b.dimensions).length &&
        (a.priority === b.priority || ruleTarget(a) === ruleTarget(b));
      return tie ? [[uid, other]] : [];
    }),
  );
}

// What publishing changes from the version in force: rules added, removed, or whose rate or
// priority changed (a rule is known by its meter and conditions).
export function pricingChanges(
  before: readonly PricingRule[],
  after: readonly PricingRule[],
): PricingChange[] {
  const previous = new Map(before.map((rule) => [ruleTarget(rule), rule]));
  const next = new Map(after.map((rule) => [ruleTarget(rule), rule]));
  const changes: PricingChange[] = [];
  for (const [target, to] of next) {
    const from = previous.get(target);
    if (!from) {
      changes.push({ kind: 'added', meter: to.meter, dimensions: to.dimensions, to });
    } else if (from.rate !== to.rate || from.priority !== to.priority) {
      changes.push({ kind: 'changed', meter: to.meter, dimensions: to.dimensions, from, to });
    }
  }
  for (const [target, from] of previous) {
    if (!next.has(target)) {
      changes.push({ kind: 'removed', meter: from.meter, dimensions: from.dimensions, from });
    }
  }
  return changes;
}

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
    ? Number(form.amount.trim()) * DURATION_UNITS[form.unit]
    : undefined;
}

function ttlValid(seconds: number | undefined): boolean {
  return (
    seconds !== undefined &&
    seconds >= RESERVATION_TTL_MIN_SECONDS &&
    seconds <= RESERVATION_TTL_MAX_SECONDS
  );
}

export function unitNameValid(typed: string): boolean {
  const name = typed.trim();
  return name.length > 0 && name.length <= USAGE_UNIT_NAME_MAX_LENGTH;
}

export function debtLimitValid(typed: string): boolean {
  return RATE_PATTERN.test(typed.trim()) && decimal(typed) <= DEBT_LIMIT_MAX;
}

// What the API would refuse in the reservation durations: outside 1 minute to 7 days, or a
// default beyond the maximum.
export function reservationProblems(
  defaultTtl: DurationForm,
  maxTtl: DurationForm,
): ReservationField[] {
  const low = durationSeconds(defaultTtl);
  const high = durationSeconds(maxTtl);
  return [
    ...(ttlValid(low) ? [] : (['defaultTtl'] as const)),
    ...(ttlValid(high) ? [] : (['maxTtl'] as const)),
    ...(low !== undefined && high !== undefined && low > high ? (['defaultOverMax'] as const) : []),
  ];
}
